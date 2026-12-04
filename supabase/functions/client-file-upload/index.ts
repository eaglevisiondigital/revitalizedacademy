import { handleRequest } from "../member-document-upload/handler.ts";

Deno.serve((request) => handleRequest(request, { clientWorkspace: true }));
