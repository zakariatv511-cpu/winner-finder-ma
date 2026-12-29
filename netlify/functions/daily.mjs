import {sendJob} from '../../lib/dispatch.js';
export const config={schedule:'0 6 * * *'};
export default async function daily(){
 await sendJob('/api/cron');
}
