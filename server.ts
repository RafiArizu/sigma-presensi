import { closeActivityLoggers } from './adapters/activityLogger.js';
import { closeEmailTransporter } from './adapters/emailSender.js';
import { closeFaceDetectorSession } from './adapters/faceDetector.js';
import { app } from './app.js';
import { startDailyWorkSessionScheduler } from './services/DailyWorkSession.service.js';

const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, '127.0.0.1', () => {
  console.log(`SIGMA API listening on http://127.0.0.1:${port}`);
  startDailyWorkSessionScheduler();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void Promise.allSettled([
      closeActivityLoggers(),
      closeEmailTransporter(),
      closeFaceDetectorSession(),
    ]).finally(() => {
      server.close(() => process.exit(0));
    });
  });
}
