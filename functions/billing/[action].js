import { billing } from '../../v2/src/billing.mjs';
export const onRequest = ({request,env,params}) => billing(request,env,params.action);
