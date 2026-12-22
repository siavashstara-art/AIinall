import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { AuditLogService } from '../audit-logs/service.js';
import type { StorageConfig } from '../configuration/env.js';
import { AppError } from '../configuration/errors.js';

export type StoredFileCategory =
  | 'GENERATED_IMAGE'
  | 'GENERATED_VIDEO'
  | 'DOCUMENT'
  | 'USER_UPLOAD'
  | 'CONVERSATION_ATTACHMENT'
  | 'GENERATED_FILE';

export interface StoredFileMetadata {
  id: string;
  ownerUserId: string;
  category: StoredFileCategory;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  retentionDays: number;
  expiresAt: string;
  createdAt: string;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
]);

function sanitizeDisplayFileName(raw: string): string {
  const base = path.basename(raw || 'file.bin');
  const cleaned = base.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'file.bin';
}

/**
 * Unified storage service for AIinALL generated media, uploads, documents, and attachments.
 * Uses opaque UUID storage keys, strict base-directory confinement, ownership checks,
 * MIME allowlists, size limits, and SHA-256 digests. Never exposes internal disk paths.
 */
export class UnifiedStorageService {
  private readonly baseDir: string;
  private readonly maxFileSizeBytes: number;
  private readonly metadataById = new Map<string, StoredFileMetadata & { storageKey: string }>();

  constructor(
    config: StorageConfig,
    private readonly audit: AuditLogService,
  ) {
    this.baseDir = path.resolve(config.storageDir);
    this.maxFileSizeBytes = config.maxFileSizeBytes;
  }

  private resolveSafePath(storageKey: string): string {
    if (!/^[a-f0-9-]{36}$/i.test(storageKey)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid storage identifier.');
    }
    const candidate = path.resolve(this.baseDir, `${storageKey}.bin`);
    if (!candidate.startsWith(this.baseDir + path.sep)) {
      throw new AppError(400, 'PATH_OUTSIDE_WORKSPACE', 'Resolved storage path violates directory boundary.');
    }
    return candidate;
  }

  public async storeFile(input: {
    ownerUserId: string;
    category: StoredFileCategory;
    originalName: string;
    mimeType: string;
    content: Buffer;
    retentionDays?: number;
    correlationId: string;
  }): Promise<StoredFileMetadata> {
    const normalizedMime = input.mimeType.trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      throw new AppError(400, 'VALIDATION_ERROR', `File MIME type '${normalizedMime}' is not permitted.`);
    }
    if (input.content.byteLength === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Uploaded file content cannot be empty.');
    }
    if (input.content.byteLength > this.maxFileSizeBytes) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `File exceeds maximum allowed size of ${this.maxFileSizeBytes} bytes.`,
      );
    }

    const id = crypto.randomUUID();
    const safeDiskPath = this.resolveSafePath(id);
    await fs.mkdir(this.baseDir, { recursive: true });
    await fs.writeFile(safeDiskPath, input.content);

    const sha256 = crypto.createHash('sha256').update(input.content).digest('hex');
    const retentionDays = Math.max(1, Math.min(365, Math.floor(input.retentionDays ?? 30)));
    const createdAtDate = new Date();
    const expiresAtDate = new Date(createdAtDate.getTime() + retentionDays * 86_400_000);

    const record: StoredFileMetadata & { storageKey: string } = {
      id,
      storageKey: id,
      ownerUserId: input.ownerUserId,
      category: input.category,
      originalName: sanitizeDisplayFileName(input.originalName),
      mimeType: normalizedMime,
      sizeBytes: input.content.byteLength,
      sha256,
      retentionDays,
      expiresAt: expiresAtDate.toISOString(),
      createdAt: createdAtDate.toISOString(),
    };
    this.metadataById.set(id, record);

    await this.audit.record({
      actorUserId: input.ownerUserId,
      action: 'storage.file_stored',
      resourceType: 'storage_file',
      resourceId: id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        category: record.category,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        sha256: record.sha256,
      },
    });

    return this.toPublicMetadata(record);
  }

  public listFilesForUser(ownerUserId: string, category?: StoredFileCategory): StoredFileMetadata[] {
    const out: StoredFileMetadata[] = [];
    for (const rec of this.metadataById.values()) {
      if (rec.ownerUserId !== ownerUserId) continue;
      if (category && rec.category !== category) continue;
      out.push(this.toPublicMetadata(rec));
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public getFileMetadata(fileId: string, requesterUserId: string, isAdmin = false): StoredFileMetadata {
    const rec = this.metadataById.get(fileId);
    if (!rec) {
      throw new AppError(404, 'NOT_FOUND', 'Stored file not found.');
    }
    if (rec.ownerUserId !== requesterUserId && !isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this file.');
    }
    return this.toPublicMetadata(rec);
  }

  public async readFileContent(
    fileId: string,
    requesterUserId: string,
    isAdmin = false,
  ): Promise<{ metadata: StoredFileMetadata; content: Buffer }> {
    const rec = this.metadataById.get(fileId);
    if (!rec) {
      throw new AppError(404, 'NOT_FOUND', 'Stored file not found.');
    }
    if (rec.ownerUserId !== requesterUserId && !isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to download this file.');
    }
    if (Date.parse(rec.expiresAt) < Date.now()) {
      throw new AppError(404, 'NOT_FOUND', 'Stored file retention period has expired.');
    }
    const safeDiskPath = this.resolveSafePath(rec.storageKey);
    const content = await fs.readFile(safeDiskPath);
    return {
      metadata: this.toPublicMetadata(rec),
      content,
    };
  }

  public async deleteFile(
    fileId: string,
    requesterUserId: string,
    correlationId: string,
    isAdmin = false,
  ): Promise<{ deleted: true; id: string }> {
    const rec = this.metadataById.get(fileId);
    if (!rec) {
      throw new AppError(404, 'NOT_FOUND', 'Stored file not found.');
    }
    if (rec.ownerUserId !== requesterUserId && !isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to delete this file.');
    }
    const safeDiskPath = this.resolveSafePath(rec.storageKey);
    try {
      await fs.unlink(safeDiskPath);
    } catch {
      // Ignore missing underlying file during cleanup
    }
    this.metadataById.delete(fileId);

    await this.audit.record({
      actorUserId: requesterUserId,
      action: 'storage.file_deleted',
      resourceType: 'storage_file',
      resourceId: fileId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { category: rec.category },
    });

    return { deleted: true, id: fileId };
  }

  private toPublicMetadata(rec: StoredFileMetadata & { storageKey: string }): StoredFileMetadata {
    return {
      id: rec.id,
      ownerUserId: rec.ownerUserId,
      category: rec.category,
      originalName: rec.originalName,
      mimeType: rec.mimeType,
      sizeBytes: rec.sizeBytes,
      sha256: rec.sha256,
      retentionDays: rec.retentionDays,
      expiresAt: rec.expiresAt,
      createdAt: rec.createdAt,
    };
  }
}
