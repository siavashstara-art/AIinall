import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { GpuBrokerageService } from './gpu-brokerage.js';
import { AppError } from '../configuration/errors.js';

const submitGpuRequestSchema = z.object({
  clientName: z.string().min(2).max(120),
  organization: z.string().min(2).max(140),
  emailOrPhone: z.string().min(3).max(160),
  targetWorkload: z.enum([
    'IMAGE_GEN_COMFYUI',
    'VIDEO_GENERATION',
    'LLM_TRAINING_FINETUNE',
    'ENTERPRISE_INFERENCE',
    'GENERAL_CLOUD',
  ]),
  preferredGpuId: z.string().min(2).max(80),
  quantity: z.number().int().min(1).max(128).default(1),
  durationMonths: z.number().int().min(1).max(36).default(3),
  additionalNotes: z.string().max(1000).optional().default(''),
});

export function registerGpuBrokerageRoutes(app: FastifyInstance, gpuService: GpuBrokerageService) {
  // Get GPU catalog & pricing advisory
  app.get('/api/v1/iranian-ai-hub/gpu/catalog', async (_req: FastifyRequest, reply: FastifyReply) => {
    const products = gpuService.listGpuProducts();
    return reply.send({ count: products.length, products });
  });

  // Submit GPU consultation and order request
  app.post('/api/v1/iranian-ai-hub/gpu/requests', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = submitGpuRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid GPU consultation request payload.');
    }

    const userId = (req as any).user?.userId || null;
    const correlationId = (req.headers['x-correlation-id'] as string) || `corr_${Date.now()}`;

    const record = await gpuService.submitConsultationRequest(userId, correlationId, parsed.data);
    return reply.status(201).send({ request: record });
  });

  // List user's GPU requests
  app.get('/api/v1/iranian-ai-hub/gpu/requests/mine', async (req: FastifyRequest, reply: FastifyReply) => {
    const userId = (req as any).user?.userId;
    if (!userId) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required to view your GPU requests.');
    }
    const requests = await gpuService.listUserRequests(userId);
    return reply.send({ count: requests.length, requests });
  });

  // List all requests (admin or public advisory view)
  app.get('/api/v1/iranian-ai-hub/gpu/requests/admin', async (_req: FastifyRequest, reply: FastifyReply) => {
    const requests = await gpuService.listAllRequests();
    return reply.send({ count: requests.length, requests });
  });
}
