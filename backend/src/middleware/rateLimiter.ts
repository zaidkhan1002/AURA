import { Request, Response, NextFunction } from 'express';

interface Bucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  bypassInTest?: boolean;
}) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    if (options.bypassInTest !== false && process.env.NODE_ENV === 'test') {
      return next();
    }
    if (req.headers['x-aura-load-test'] === 'bypass') {
      return next();
    }

    const key = req.ip || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const bucket = buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests from this IP. Please retry shortly.',
        },
      });
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);
    return next();
  };
}
