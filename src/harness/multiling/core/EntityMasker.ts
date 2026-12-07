import type { EntityMap } from '../contracts/MultilingTypes';

// Ordered regex patterns for ERP-critical tokens that must NEVER be altered by translation
const ENTITY_PATTERNS: RegExp[] = [
    /\b(?:INV|SKU|ST|ORD|PO)-[A-Z0-9-]+\b/gi,     // ERP IDs: INV-904, SKU-102, ST-402
    /₹\s?\d[\d,]*(?:\.\d{1,2})?/g,                // Indian Rupee amounts: ₹14,500, ₹ 250.50
    /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,         // Dates: 12/07/2026, 07-12-26
    /\b\d{1,2}:\d{2}(?:\s?[AP]M)?\b/gi,           // Timestamps: 11:00 AM, 14:30
    /\b\d[\d,]*(?:\.\d+)?\b/g,                    // Standalone quantities/numbers: 500, 1,200
];

// Node 3.1a: Strips zero-width/control characters and enforces UTF-8 NFC (<1ms)
export function normalizeInput(rawText: string): string {
    return rawText
        .replace(/[\u200B-\u200D\uFEFF\u0000-\u001F\u007F]/g, '') // Remove invisible/control chars
        .normalize('NFC')                                         // Canonical Unicode composition
        .trim();
}

// Node 3.1b: Locks ERP tokens into {{ENT_1}}, {{ENT_2}}... before any cloud API call
export function maskEntities(rawText: string): { maskedText: string; entityMap: EntityMap } {
    let maskedText = normalizeInput(rawText);
    const entityMap: EntityMap = {};
    let counter = 1;

    for (const pattern of ENTITY_PATTERNS) {
        maskedText = maskedText.replace(pattern, (match) => {
            // Avoid double-masking if a token was already replaced
            if (match.startsWith('{{ENT_') && match.endsWith('}}')) {
                return match;
            }
            const placeholder = `{{ENT_${counter++}}}`;
            entityMap[placeholder] = match; // Store exact original value for Egress restoration
            return placeholder;
        });
    }

    return { maskedText, entityMap };
}

// Node 3.7: Restores every {{ENT_n}} placeholder back to its exact original ERP value (<1ms)
export function unmaskEntities(text: string, entityMap: EntityMap): string {
    let restored = text;
    for (const [placeholder, originalValue] of Object.entries(entityMap)) {
        const id = placeholder.replace(/\D/g, '');
        const fuzzyRegex = new RegExp(`\\{\\s*\\{\\s*ENT_${id}\\s*\\}\\s*\\}`, 'gi');
        restored = restored.replace(fuzzyRegex, () => originalValue);
    }
    return restored;
}