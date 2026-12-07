import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { env } from '../../config/env';
import { badRequest } from '../../common/http-error';

export const uploadDir = path.resolve(env.UPLOAD_DIR);
fs.mkdirSync(uploadDir, { recursive: true });

/** Extension -> accepted MIME types. Anything else is refused before it touches the disk. */
const ALLOWED: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.dwg': ['image/vnd.dwg', 'application/acad', 'application/x-dwg', 'application/octet-stream'],
};

export const ACCEPTED_EXTENSIONS = Object.keys(ALLOWED);

export const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    // never trust the client's filename on disk
    filename: (_req, file, cb) => {
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`);
    },
  }),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimes = ALLOWED[ext];
    if (!mimes || !mimes.includes(file.mimetype)) {
      cb(badRequest(`Unsupported file type. Allowed: ${ACCEPTED_EXTENSIONS.join(', ')}`));
      return;
    }
    cb(null, true);
  },
});

/**
 * The extension and the Content-Type both come from the client, so after the upload we also
 * check the first bytes of the file. A renamed .exe won't start with %PDF.
 */
const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  '.pdf': (b) => b.subarray(0, 4).toString('latin1') === '%PDF',
  '.png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  '.jpg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  '.docx': (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])),
  '.xlsx': (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])),
  '.dwg': (b) => b.subarray(0, 4).toString('latin1') === 'AC10',
};

export async function verifySignature(filePath: string, originalName: string) {
  const ext = path.extname(originalName).toLowerCase();
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const head = Buffer.alloc(16);
    await handle.read(head, 0, 16, 0);
    return SIGNATURES[ext]?.(head) ?? false;
  } finally {
    await handle.close();
  }
}

export async function removeQuietly(filePath: string) {
  await fs.promises.unlink(filePath).catch(() => undefined);
}
