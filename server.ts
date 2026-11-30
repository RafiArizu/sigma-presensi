import { app } from './app.js';
import { startDailyWorkSessionScheduler } from './services/DailyWorkSession.service.js';

const port = Number(process.env.PORT ?? 4000);
app.listen(port, '127.0.0.1', () => {
  console.log(`SIGMA API listening on http://127.0.0.1:${port}`);
  startDailyWorkSessionScheduler();
});
