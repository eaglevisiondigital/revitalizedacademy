import { handleRequest } from "../member-document-upload/handler.ts";

Deno.serve((request) => handleRequest(request, {
  clientWorkspace: true,
  stagingOrigin: {
    supabaseUrl: "https://ferlxtisjxdvkjkgkqiy.supabase.co",
    origin: "https://deploy-preview-277--revitalizedacademy.netlify.app",
  },
}));
