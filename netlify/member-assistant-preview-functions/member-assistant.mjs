import { createHandler, createKnowledge } from '../lib/member-assistant.mjs';
import index from '../../config/member-assistant.json' with { type: 'json' };
import { binding, extracts } from './_shared/binding.mjs';

export default createHandler(binding, createKnowledge(index, extracts));
