import { randomUUID } from 'node:crypto';
import type { DataStore } from '../database/types.js';
import type { AuditLogService } from '../audit-logs/service.js';

export interface GpuProduct {
  id: string;
  nameFa: string;
  nameEn: string;
  category: 'DATACENTER_GPU' | 'WORKSTATION_GPU' | 'CLOUD_CLUSTER';
  vramGb: number;
  architecture: string;
  bestForFa: string;
  bestForEn: string;
  hourlyRateToman: number;
  monthlyRateToman: number;
  specsSummaryFa: string;
  specsSummaryEn: string;
  stockStatus: 'AVAILABLE' | 'RESERVATION_REQUIRED' | 'COMING_SOON';
}

export interface GpuConsultationRequest {
  id: string;
  userId: string | null;
  clientName: string;
  organization: string;
  emailOrPhone: string;
  targetWorkload: 'IMAGE_GEN_COMFYUI' | 'VIDEO_GENERATION' | 'LLM_TRAINING_FINETUNE' | 'ENTERPRISE_INFERENCE' | 'GENERAL_CLOUD';
  preferredGpuId: string;
  quantity: number;
  durationMonths: number;
  additionalNotes: string;
  status: 'PENDING_ADVISORY' | 'QUOTATION_SENT' | 'CONTRACT_PROCESSING' | 'COMPLETED';
  adminNotes?: string | null;
  createdAt: string;
}

const GPU_PRODUCTS: GpuProduct[] = [
  {
    id: 'gpu-h100-sxm',
    nameFa: 'ان‌ویدیا H100 80GB SXM5',
    nameEn: 'NVIDIA H100 80GB SXM5',
    category: 'DATACENTER_GPU',
    vramGb: 80,
    architecture: 'Hopper',
    bestForFa: 'آموزش مدل‌های زنگی بزرگ، تولید ویدیوی سنگین (Sora / Wan2.1) و اینفرنس مقیاس‌پذیر',
    bestForEn: 'Large-scale LLM training, heavy video generation (Sora/Wan2.1), and scalable enterprise inference.',
    hourlyRateToman: 450000,
    monthlyRateToman: 185000000,
    specsSummaryFa: 'پشتیبانی از Transformer Engine، پهنای باند ۳.۳۵ ترابایت بر ثانیه، اتصال NVLink 4.0',
    specsSummaryEn: 'Transformer Engine, 3.35 TB/s memory bandwidth, NVLink 4.0 interconnect.',
    stockStatus: 'AVAILABLE',
  },
  {
    id: 'gpu-a100-80gb',
    nameFa: 'ان‌ویدیا A100 80GB PCIe / SXM',
    nameEn: 'NVIDIA A100 80GB',
    category: 'DATACENTER_GPU',
    vramGb: 80,
    architecture: 'Ampere',
    bestForFa: 'fine-tuning مدل‌های Stable Diffusion XL / Flux و سرورهای RAG سازمانی',
    bestForEn: 'Stable Diffusion XL & Flux fine-tuning, enterprise RAG servers.',
    hourlyRateToman: 280000,
    monthlyRateToman: 110000000,
    specsSummaryFa: 'حافظه حجاب HBM2e با ظرفیت ۸۰ گیگابایت، Multi-Instance GPU (MIG)',
    specsSummaryEn: '80GB HBM2e high-bandwidth memory, Multi-Instance GPU (MIG) support.',
    stockStatus: 'AVAILABLE',
  },
  {
    id: 'gpu-rtx-4090',
    nameFa: 'ان‌ویدیا RTX 4090 24GB OC',
    nameEn: 'NVIDIA RTX 4090 24GB',
    category: 'WORKSTATION_GPU',
    vramGb: 24,
    architecture: 'Ada Lovelace',
    bestForFa: 'اجرای ComfyUI، تولید تصویر باکیفیت بالا، استقرار لورا (LoRA) و استودیوهای انیمیشن',
    bestForEn: 'ComfyUI execution, high-res image generation, LoRA training, animation studios.',
    hourlyRateToman: 95000,
    monthlyRateToman: 38000000,
    specsSummaryFa: 'معماری Ada Lovelace، هسته‌های نسل چهارم Tensor، DLSS 3.5، مقرون‌به‌صرفه',
    specsSummaryEn: 'Ada Lovelace architecture, 4th gen Tensor cores, DLSS 3.5, excellent price-performance.',
    stockStatus: 'AVAILABLE',
  },
  {
    id: 'gpu-l40s',
    nameFa: 'ان‌ویدیا L40S 48GB',
    nameEn: 'NVIDIA L40S 48GB',
    category: 'DATACENTER_GPU',
    vramGb: 48,
    architecture: 'Ada Lovelace',
    bestForFa: 'نسل جدید تولید تصاویر مولتی‌مدال، رندرینگ سه‌بعدی و مدل‌های ویدیویی بلادرنگ',
    bestForEn: 'Exceptional generative AI performance, heavy graphics and visual computing workloads.',
    hourlyRateToman: 180000,
    monthlyRateToman: 72000000,
    specsSummaryFa: 'عملکرد فوق‌العاده در هوش مصنوعی مولد، گرافیک و محاسبات گرافیکی سنگین',
    specsSummaryEn: 'Exceptional generative AI performance, heavy graphics and visual computing workloads.',
    stockStatus: 'RESERVATION_REQUIRED',
  },
  {
    id: 'cluster-hybrid-cloud',
    nameFa: 'کلاستر ابری اختصاصی (تهران + فرانکفورت)',
    nameEn: 'Dedicated Hybrid Cloud Cluster',
    category: 'CLOUD_CLUSTER',
    vramGb: 320,
    architecture: 'Multi-Node Cluster',
    bestForFa: 'استقرار کلاستر اختصاصی ابری با اتصال پرسرعت بدون قطعی برای استارتاپ‌های هوش مصنوعی',
    bestForEn: 'Dedicated cloud cluster deployment with high-speed zero-downtime connectivity for AI startups.',
    hourlyRateToman: 1200000,
    monthlyRateToman: 490000000,
    specsSummaryFa: 'پشتیبانی ۲۴ ساعته مهندسی، پهنای باند نامحدود داخلی، پایداری ۹۹.۹ درصد',
    specsSummaryEn: '24/7 engineering support, unlimited domestic bandwidth, 99.9% uptime SLA.',
    stockStatus: 'AVAILABLE',
  },
];

const GPU_REQUESTS_STORAGE_KEY = 'lab_store.iranian_ai_hub.gpu_requests.v1';

export class GpuBrokerageService {
  constructor(
    private store: DataStore | null,
    private audit: AuditLogService | null,
    private memoryRequests: GpuConsultationRequest[] = []
  ) {}

  public listGpuProducts(): GpuProduct[] {
    return GPU_PRODUCTS;
  }

  private async loadRequests(): Promise<GpuConsultationRequest[]> {
    if (!this.store) return this.memoryRequests;
    const cfg = await this.store.findSystemConfig(GPU_REQUESTS_STORAGE_KEY);
    if (!cfg || !Array.isArray(cfg.valueJson)) return [];
    return cfg.valueJson as GpuConsultationRequest[];
  }

  private async saveRequests(items: GpuConsultationRequest[]): Promise<void> {
    if (!this.store) {
      this.memoryRequests.length = 0;
      this.memoryRequests.push(...items);
      return;
    }
    await this.store.upsertSystemConfig({
      key: GPU_REQUESTS_STORAGE_KEY,
      category: 'OPERATIONS',
      valueJson: items,
      description: 'GPU & Cloud Server Brokerage consultation and order requests.',
      isSensitive: false,
      updatedByUserId: null,
    });
  }

  public async submitConsultationRequest(
    userId: string | null,
    correlationId: string,
    body: {
      clientName: string;
      organization: string;
      emailOrPhone: string;
      targetWorkload: 'IMAGE_GEN_COMFYUI' | 'VIDEO_GENERATION' | 'LLM_TRAINING_FINETUNE' | 'ENTERPRISE_INFERENCE' | 'GENERAL_CLOUD';
      preferredGpuId: string;
      quantity: number;
      durationMonths: number;
      additionalNotes: string;
    }
  ): Promise<GpuConsultationRequest> {
    const selectedGpu = GPU_PRODUCTS.find((g) => g.id === body.preferredGpuId);
    if (!selectedGpu) {
      throw new Error('Selected GPU model is invalid or unavailable.');
    }

    const request: GpuConsultationRequest = {
      id: `gpu_req_${randomUUID()}`,
      userId,
      clientName: body.clientName.trim(),
      organization: body.organization.trim(),
      emailOrPhone: body.emailOrPhone.trim(),
      targetWorkload: body.targetWorkload,
      preferredGpuId: body.preferredGpuId,
      quantity: Math.max(1, body.quantity || 1),
      durationMonths: Math.max(1, body.durationMonths || 1),
      additionalNotes: (body.additionalNotes || '').trim(),
      status: 'PENDING_ADVISORY',
      adminNotes: 'درخواست شما دریافت شد. کارشناسان فنی و فروش سخت‌افزار AIinALL در حال بررسی نیازسنجی و تخصیص منابع ابری هستند.',
      createdAt: new Date().toISOString(),
    };

    const requests = await this.loadRequests();
    requests.unshift(request);
    await this.saveRequests(requests.slice(0, 200));

    if (this.audit) {
      await this.audit.record({
        actorUserId: userId || 'system',
        action: 'GPU_BROKERAGE_CONSULTATION_SUBMITTED',
        resourceType: 'GPU_CONSULTATION',
        resourceId: request.id,
        correlationId,
        outcome: 'SUCCESS',
        metadata: {
          gpuId: request.preferredGpuId,
          workload: request.targetWorkload,
          organization: request.organization,
        },
      });
    }

    return request;
  }

  public async listUserRequests(userId: string): Promise<GpuConsultationRequest[]> {
    const requests = await this.loadRequests();
    return requests.filter((r) => r.userId === userId);
  }

  public async listAllRequests(): Promise<GpuConsultationRequest[]> {
    return await this.loadRequests();
  }
}
