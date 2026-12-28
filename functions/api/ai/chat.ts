/* دردشة تطبيق التعليم /ai/ — الكود في ai-app/src/server/chat.ts */
import { chat } from '../../../ai-app/src/server/chat';

export const onRequestPost = ({ request }: { request: Request }): Promise<Response> => chat(request);
