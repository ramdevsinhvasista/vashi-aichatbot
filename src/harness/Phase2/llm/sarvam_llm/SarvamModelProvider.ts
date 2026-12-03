import 'dotenv/config';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import process from 'node:process';


// 1. Configure the OpenAI-compatible provider adapter for Sarvam AI V2
const sarvam = createOpenAICompatible({
    name: 'sarvam',
    baseURL: process.env.VITE_SARVAM_ENDPOINT ?? '',
    apiKey: process.env.VITE_SARVAM_API_KEY,
});

export const sarvamModel = sarvam.chatModel(process.env.VITE_SARVAM_MODEL ?? '');