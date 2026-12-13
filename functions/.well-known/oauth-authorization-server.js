import {issuer,reply,configured,orbitOrigin} from '../../v2/src/assistant-oauth.mjs';
export const onRequestGet=({request,env})=>new URL(request.url).origin===orbitOrigin&&configured(env)?reply(issuer):reply({},404);
