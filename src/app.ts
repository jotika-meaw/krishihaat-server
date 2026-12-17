import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './app/config';
import { globalErrorHandler } from './app/middlewares/globalErrorHandler';
import { notFound } from './app/middlewares/notFound';
import router from './app/routes';

const app = express();

app.use(helmet());
app.use(cors({ origin: config.clientUrls, credentials: true }));
// BetterAuth handler is mounted here in Phase 3 (before express.json)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true })); // SSLCommerz posts form data
app.use(cookieParser());
if (config.env !== 'production') app.use(morgan('dev'));

app.get('/', (_req, res) => {
  res.json({ success: true, message: 'KrishiHaat API is running' });
});
app.get('/api/health', (_req, res) => {
  res.json({ success: true, status: 'ok', time: new Date().toISOString() });
});

app.use('/api', router);
app.use(notFound);
app.use(globalErrorHandler);

export default app;
