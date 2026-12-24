import {giftWorkflow} from './_shared/gift-workflow.mjs';

export default async function(request: Request, context: unknown) {
  return giftWorkflow({get:(name: string)=>Netlify.env.get(name)},{context})(request);
}
export const config = {path: ['/api/gifts','/api/gifts/','/api/gifts/form','/api/gifts/buy','/api/gifts/invoices','/api/gifts/redeem','/api/gifts/staff-order','/api/gifts/staff-reverse']};
