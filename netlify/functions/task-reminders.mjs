// Runs every hour on Netlify and emails the task reminders that are due
// (from 08:00 Israel time on each task's reminder date).
import { sendDueReminders } from './lib/tasks.mjs';

export default async () => {
  const site = process.env.URL || '';
  const r = await sendDueReminders(new Date(), site);
  console.log('task reminders', JSON.stringify(r));
  return new Response('ok');
};

export const config = { schedule: '@hourly' };
