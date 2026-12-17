// The live check's server on Vercel: POST a domain name as the body and receive the seven website results for it.
// Everything it does is in src/live.mjs, shared with the tests.
import { createHandler } from '../src/live.mjs';

const handle = createHandler();

export const POST = (request) => handle(request);
export const OPTIONS = (request) => handle(request);
export const GET = (request) => handle(request);
