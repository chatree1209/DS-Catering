// ทุกคำขอที่ขึ้นต้นด้วย /api/ ส่งต่อให้ src/api.js
import { handle } from "../../src/api.js";

export const onRequest = (context) => handle(context);
