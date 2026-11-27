import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { api } from './routes';

const app = express();
app.use(express.json({ limit: '20mb' }));
app.use('/api', api);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Dữ liệu không hợp lệ', details: err.issues });
  }
  console.error(err);
  const message = err instanceof Error ? err.message : 'Lỗi không xác định';
  res.status(500).json({ error: message });
});

const port = Number(process.env.API_PORT ?? 3001);
app.listen(port, () => {
  console.log(`API đang chạy: http://localhost:${port}/api  (web: http://localhost:3000)`);
});
