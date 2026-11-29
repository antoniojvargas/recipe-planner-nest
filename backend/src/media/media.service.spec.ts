import {
  CopyObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import type { Queue } from 'bullmq';
import sharp from 'sharp';
import type { StorageConfig } from '../config/index.js';
import { CreateUploadUrlDto } from './dto/create-upload-url.dto.js';
import {
  ALLOWED_IMAGE_TYPES,
  type AllowedImageType,
  IMAGE_EXTENSIONS,
  IMAGE_URL_TTL_SECONDS,
  MAX_IMAGE_BYTES,
  UPLOAD_URL_TTL_SECONDS,
} from './media.constants.js';
import {
  DELETE_IMAGE_JOB,
  imageObjectKeys,
  MEDIA_QUEUE_NAME,
  THUMBNAIL_JOB,
  thumbnailJobId,
  thumbnailKey,
  type MediaJobData,
} from './media.queue.js';
import { MediaService } from './media.service.js';

interface PostPolicy {
  expiration: string;
  conditions: unknown[];
}

interface ServiceDoubles {
  service: MediaService;
  internal: { send: ReturnType<typeof vi.fn> };
  queue: { add: ReturnType<typeof vi.fn> };
}

const config = {
  bucket: 'recipes',
  publicEndpoint: 'http://localhost:9000',
} as StorageConfig;

function createDoubles(): ServiceDoubles {
  const publicS3 = new S3Client({
    endpoint: config.publicEndpoint,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: 'minioadmin', secretAccessKey: 'minioadmin' },
  });
  const internal = { send: vi.fn() };
  const queue = { add: vi.fn().mockResolvedValue({ id: 'job-1' }) };

  const service = new MediaService(
    publicS3,
    internal as unknown as S3Client,
    config,
    queue as unknown as Queue<MediaJobData>,
  );

  return { service, internal, queue };
}

function createService(): MediaService {
  return createDoubles().service;
}

function policyOf(fields: Record<string, string>): PostPolicy {
  return JSON.parse(Buffer.from(fields.Policy!, 'base64').toString('utf8')) as PostPolicy;
}

function dto(contentType: AllowedImageType, size: number): CreateUploadUrlDto {
  return { contentType, size };
}

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: '#ffffff' },
  })
    .png()
    .toBuffer();
}

/** Respuesta de `GetObject` con el cuerpo ya en memoria. */
function objectBody(bytes: Buffer): { Body: { transformToByteArray: () => Promise<Uint8Array> } } {
  return { Body: { transformToByteArray: () => Promise.resolve(new Uint8Array(bytes)) } };
}

function notFoundError(): S3ServiceException {
  return new S3ServiceException({
    name: 'NotFound',
    $fault: 'client',
    $metadata: { httpStatusCode: 404 },
    message: 'Not Found',
  });
}

describe('MediaService', () => {
  const householdId = '64b7f9c2a1e4d3c2b1a09999';
  const key = `households/${householdId}/foto.png`;

  describe('createUploadUrl', () => {
    it('firma un POST bajo el prefijo del hogar con el host público y el bucket', async () => {
      const service = createService();

      const result = await service.createUploadUrl(householdId, dto('image/jpeg', 1024));

      expect(result.url).toBe('http://localhost:9000/recipes');
      expect(result.key).toMatch(new RegExp(`^pending/${householdId}/[0-9a-f-]{36}\\.jpg$`));
      expect(result.fields.key).toBe(result.key);
      expect(result.fields['Content-Type']).toBe('image/jpeg');
      expect(result.fields['X-Amz-Signature']).toMatch(/^[0-9a-f]{64}$/);
    });

    it('usa la extensión del catálogo para cada tipo permitido', async () => {
      const service = createService();

      for (const contentType of ALLOWED_IMAGE_TYPES) {
        const result = await service.createUploadUrl(householdId, dto(contentType, 2048));

        expect(result.key.endsWith(`.${IMAGE_EXTENSIONS[contentType]}`)).toBe(true);
        expect(result.fields['Content-Type']).toBe(contentType);
      }
    });

    it('limita el POST al tipo y al tamaño declarado', async () => {
      const service = createService();
      const size = 3 * 1024 * 1024;

      const result = await service.createUploadUrl(householdId, dto('image/webp', size));
      const policy = policyOf(result.fields);

      expect(policy.conditions).toEqual(
        expect.arrayContaining([
          ['eq', '$Content-Type', 'image/webp'],
          ['content-length-range', 1, size],
        ]),
      );
    });

    it('caduca a los cinco minutos', async () => {
      const before = Date.now();
      const service = createService();

      const result = await service.createUploadUrl(householdId, dto('image/png', 1));
      const expiresInMs = result.expiresAt.getTime() - before;

      expect(expiresInMs).toBeGreaterThanOrEqual(UPLOAD_URL_TTL_SECONDS * 1_000 - 1_000);
      expect(expiresInMs).toBeLessThanOrEqual(UPLOAD_URL_TTL_SECONDS * 1_000 + 1_000);
    });

    it('genera una clave distinta en cada petición', async () => {
      const service = createService();

      const first = await service.createUploadUrl(householdId, dto('image/png', 1));
      const second = await service.createUploadUrl(householdId, dto('image/png', 1));

      expect(first.key).not.toBe(second.key);
    });
  });

  describe('inspectImage', () => {
    it('rechaza una clave que no está bajo el prefijo del hogar', async () => {
      const { service, internal } = createDoubles();

      await expect(
        service.inspectImage(householdId, 'households/otro-hogar/foto.png'),
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [
          { field: 'key', message: `La clave debe empezar por households/${householdId}/` },
        ],
      });
      expect(internal.send).not.toHaveBeenCalled();
    });

    it('devuelve 404 cuando HeadObject no encuentra el objeto', async () => {
      const { service, internal } = createDoubles();
      internal.send.mockRejectedValueOnce(notFoundError());

      await expect(service.inspectImage(householdId, key)).rejects.toMatchObject({
        code: 'NOT_FOUND',
        message: 'La imagen no existe',
      });
    });

    it('rechaza objetos de más de 5 MiB sin descargarlos', async () => {
      const { service, internal } = createDoubles();
      internal.send.mockResolvedValueOnce({ ContentLength: MAX_IMAGE_BYTES + 1 });

      await expect(service.inspectImage(householdId, key)).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ field: 'key', message: 'La imagen no puede superar los 5 MiB' }],
      });
      expect(internal.send).toHaveBeenCalledTimes(1);
    });

    it('rechaza tipos que no son imagen', async () => {
      const { service, internal } = createDoubles();
      internal.send.mockResolvedValueOnce({ ContentLength: 10, ContentType: 'image/gif' });

      await expect(service.inspectImage(householdId, key)).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
      });
      expect(internal.send).toHaveBeenCalledTimes(1);
    });

    it('rechaza un objeto que sharp no puede leer', async () => {
      const { service, internal } = createDoubles();
      internal.send
        .mockResolvedValueOnce({ ContentLength: 12, ContentType: 'image/png' })
        .mockResolvedValueOnce(objectBody(Buffer.from('no soy una imagen')));

      await expect(service.inspectImage(householdId, key)).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ field: 'key', message: 'El objeto no es una imagen válida' }],
      });
    });

    it('devuelve la clave, el tamaño y las dimensiones reales', async () => {
      const { service, internal } = createDoubles();
      const bytes = await png(1200, 800);
      internal.send
        .mockResolvedValueOnce({ ContentLength: bytes.length, ContentType: 'image/png' })
        .mockResolvedValueOnce(objectBody(bytes));

      const image = await service.inspectImage(householdId, key);

      expect(image).toEqual({
        key,
        width: 1200,
        height: 800,
        size: bytes.length,
      });
      expect(internal.send.mock.calls[0]?.[0]).toBeInstanceOf(HeadObjectCommand);
    });

    it('promociona la subida pendiente a una clave definitiva al confirmar', async () => {
      const { service, internal } = createDoubles();
      const bytes = await png(10, 10);
      const pendingKey = `pending/${householdId}/foto.png`;
      internal.send
        .mockResolvedValueOnce({ ContentLength: bytes.length, ContentType: 'image/png' })
        .mockResolvedValueOnce(objectBody(bytes))
        .mockResolvedValueOnce({});

      const image = await service.inspectImage(householdId, pendingKey);

      expect(image.key).toBe(key);

      const copy = internal.send.mock.calls[2]?.[0] as CopyObjectCommand;

      expect(copy).toBeInstanceOf(CopyObjectCommand);
      expect(copy.input).toMatchObject({
        Bucket: 'recipes',
        Key: key,
        CopySource: `recipes/${pendingKey}`,
      });
    });

    it('rechaza una clave pendiente de otro hogar', async () => {
      const { service, internal } = createDoubles();

      await expect(
        service.inspectImage(householdId, 'pending/otro-hogar/foto.png'),
      ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(internal.send).not.toHaveBeenCalled();
    });

    it('acepta una clave ya definitiva sin volver a copiarla', async () => {
      const { service, internal } = createDoubles();
      const bytes = await png(10, 10);
      internal.send
        .mockResolvedValueOnce({ ContentLength: bytes.length, ContentType: 'image/png' })
        .mockResolvedValueOnce(objectBody(bytes));

      const image = await service.inspectImage(householdId, key);

      expect(image.key).toBe(key);
      expect(internal.send).toHaveBeenCalledTimes(2);
      expect(internal.send.mock.calls[1]?.[0]).toBeInstanceOf(GetObjectCommand);
    });
  });

  describe('enqueueThumbnail', () => {
    it('encola media.thumbnail con reintentos y limpieza de la cola', async () => {
      const { service, queue } = createDoubles();
      const data = { householdId, recipeId: 'recipe-1', key };

      await service.enqueueThumbnail(data);

      expect(queue.add).toHaveBeenCalledWith(THUMBNAIL_JOB, data, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1_000 },
        removeOnComplete: { age: 86_400, count: 1_000 },
        removeOnFail: { age: 604_800, count: 5_000 },
        jobId: thumbnailJobId(key),
      });
      expect(MEDIA_QUEUE_NAME).toBe('media');
    });

    it('usa un jobId determinista para que dos confirmaciones de la misma imagen sean un solo trabajo', async () => {
      const { service, queue } = createDoubles();
      const data = { householdId, recipeId: 'recipe-1', key };

      await service.enqueueThumbnail(data);
      await service.enqueueThumbnail(data);
      await service.enqueueThumbnail({ ...data, key: `${key.replace(/\.png$/, '')}-otra.png` });

      const ids = queue.add.mock.calls.map(
        (call) => (call[2] as { jobId?: string } | undefined)?.jobId,
      );

      expect(ids[0]).toBe(ids[1]);
      expect(ids[0]).toBe(thumbnailJobId(key));
      expect(ids[2]).not.toBe(ids[0]);
    });
  });

  describe('signImageUrls', () => {
    it('firma el original y las dos variantes con el host público y corta caducidad', async () => {
      const { service } = createDoubles();

      const urls = await service.signImageUrls(key);

      const original = new URL(urls.originalUrl);
      const small = new URL(urls.smallUrl);
      const large = new URL(urls.largeUrl);

      expect(original.origin).toBe('http://localhost:9000');
      expect(original.pathname).toBe(`/recipes/${key}`);
      expect(small.pathname).toBe(`/recipes/${thumbnailKey(key, 320)}`);
      expect(large.pathname).toBe(`/recipes/${thumbnailKey(key, 960)}`);

      for (const url of [original, small, large]) {
        expect(url.searchParams.get('X-Amz-Expires')).toBe(String(IMAGE_URL_TTL_SECONDS));
        expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
      }
    });
  });

  describe('enqueueImageDeletion', () => {
    it('encola el borrado del original y sus variantes', async () => {
      const { service, queue } = createDoubles();

      await service.enqueueImageDeletion(householdId, 'recipe-1', key);

      expect(queue.add).toHaveBeenCalledWith(
        DELETE_IMAGE_JOB,
        {
          householdId,
          recipeId: 'recipe-1',
          keys: imageObjectKeys(key),
        },
        expect.objectContaining({ attempts: 3 }),
      );
    });

    it('rechaza claves de otro hogar sin encolar nada', async () => {
      const { service, queue } = createDoubles();

      await expect(
        service.enqueueImageDeletion(householdId, 'recipe-1', 'households/otro/foto.png'),
      ).rejects.toThrow('no pertenece al hogar');
      expect(queue.add).not.toHaveBeenCalled();
    });
  });
});
