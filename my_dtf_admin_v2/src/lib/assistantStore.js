import {createAssistant} from './assistant.js';
import {invokeAdmin} from './sb.js';

/** Instance unique : la discussion survit au changement de page, pas au rechargement. */
export const assistant=createAssistant(body=>invokeAdmin(body,'dtf-assistant'));
