import { FAST_PATH_CONFIDENCE_THRESHOLD } from '../config/MultilingConfig';
import type { ScriptStyle } from '../contracts/MultilingTypes';

// Indic Unicode blocks (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam)
const INDIC_UNICODE_REGEX = /[\u0900-\u0D7F]/;

// Hard blocklist of high-frequency Romanized Indic markers (Gujlish, Hinglish, Tanglish, Telugu)
const ROMANIZED_INDIC_MARKERS = new Set([
    'che', 'shu', 'chhe', 'mara', 'tamaru', 'ketla', 'ketlu', 'kyare', 'nu', 'no', 'ni', 'na',
    'hai', 'hain', 'kya', 'kab', 'kaise', 'kitna', 'kitne', 'kal', 'aaj', 'abhi', 'bhai',
    'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'nahi', 'enna', 'eppo', 'evlo', 'undi', 'enti', 'eppudu', 'naa', 'entha',
]);

// Everyday English + B2B ERP domain vocabulary
const COMMON_ENGLISH_WORDS = new Set([
    'a', 'an', 'and', 'any', 'all', 'amount', 'are', 'at', 'balance', 'bill', 'bills', 'by',
    'can', 'check', 'could', 'crate', 'crates', 'credit', 'cut', 'cutoff', 'delivery', 'did',
    'discount', 'dispatch', 'do', 'does', 'due', 'evening', 'find', 'for', 'from', 'get', 'give',
    'gst', 'had', 'has', 'have', 'how', 'i', 'in', 'indent', 'invoice', 'is', 'last', 'ledger',
    'limit', 'list', 'many', 'me', 'morning', 'much', 'my', 'next', 'not', 'of', 'off', 'on',
    'or', 'order', 'our', 'outlet', 'overdue', 'paid', 'payment', 'pending', 'please', 'price',
    'rate', 'report', 'route', 'should', 'show', 'sku', 'status', 'stock', 'store', 'summary',
    'tax', 'tell', 'that', 'the', 'this', 'time', 'to', 'today', 'tomorrow', 'total', 'unpaid',
    'was', 'were', 'what', 'when', 'which', 'who', 'why', 'will', 'with', 'would', 'yesterday',
    'you', 'your',
]);

const ENGLISH_SUFFIX_REGEX = /(?:ing|ed|tion|ly|ment|ness)$/i;

export interface FastPathClassification {
    route: 'CASE_A' | 'CASE_B'; // CASE_A = 0ms English Fast-Path, CASE_B = 1-Hop Sarvam
    scriptStyle: ScriptStyle;     // 'native' (Indic Unicode or English) vs 'romanized' (Hinglish/Gujlish)
    englishConfidence: number;    // 0.0 to 1.0
    hasIndicUnicode: boolean;
    romanizedHits: number;
}

// Node 3.2 & 3.3A: <1ms local script & fast-path classifier
export function classifyScriptAndFastPath(maskedText: string): FastPathClassification {
    const hasIndicUnicode = INDIC_UNICODE_REGEX.test(maskedText);

    // Any native Indic script immediately routes to CASE_B (Sarvam)
    if (hasIndicUnicode) {
        return {
            route: 'CASE_B',
            scriptStyle: 'native',
            englishConfidence: 0,
            hasIndicUnicode: true,
            romanizedHits: 0,
        };
    }

    // Strip {{ENT_n}} placeholders and punctuation to inspect actual words
    const words = maskedText
        .replace(/\{\{ENT_\d+\}\}/g, '')
        .toLowerCase()
        .split(/[^a-z]+/)
        .filter(Boolean);

    if (words.length === 0) {
        return {
            route: 'CASE_A',
            scriptStyle: 'native',
            englishConfidence: 1,
            hasIndicUnicode: false,
            romanizedHits: 0,
        };
    }

    let romanizedHits = 0;
    let englishHits = 0;

    for (const word of words) {
        if (ROMANIZED_INDIC_MARKERS.has(word)) {
            romanizedHits++;
        } else if (COMMON_ENGLISH_WORDS.has(word) || ENGLISH_SUFFIX_REGEX.test(word)) {
            englishHits++;
        }
    }

    // Hard blocklist: any Romanized Indic marker immediately routes to CASE_B
    if (romanizedHits > 0) {
        return {
            route: 'CASE_B',
            scriptStyle: 'romanized',
            englishConfidence: 0,
            hasIndicUnicode: false,
            romanizedHits,
        };
    }

    const englishConfidence = englishHits / words.length;
    const isPureEnglish = englishConfidence >= FAST_PATH_CONFIDENCE_THRESHOLD;

    return {
        route: isPureEnglish ? 'CASE_A' : 'CASE_B',
        scriptStyle: isPureEnglish ? 'native' : 'romanized',
        englishConfidence,
        hasIndicUnicode: false,
        romanizedHits: 0,
    };
}
