import { MultilingGateway } from './index';

async function runDemo() {
    const gateway = new MultilingGateway();

    const testCases = [
        { label: '1. Pure English Fast-Path', rawText: 'What is the status of INV-904?' },
        { label: '2. Romanized Gujlish', rawText: 'Mara order INV-904 nu ₹14,500 payment pending che?' },
        { label: '3. Hinglish + SKU', rawText: 'Bhai SKU-102 ka stock aaj kitna hai?' },
        { label: '4. Native Hindi', rawText: 'मेरा ऑर्डर ST-402 कब आएगा?' },
        { label: '5. Native Tamil', rawText: 'என் ஆர்டர் INV-904 நிலை என்ன?' },
    ];

    for (const tc of testCases) {
        console.log(`\n=== ${tc.label} ===`);
        const ingress = await gateway.ingress({ rawText: tc.rawText });
        console.log('Ingress:', {
            canonicalEnglish: ingress.canonicalEnglish,
            detectedLang: ingress.detectedLang,
            scriptStyle: ingress.scriptStyle,
            entityMap: ingress.entityMap,
            telemetry: ingress.ingressTelemetry,
        });

        // Simulate Step 6 English reply using the masked placeholder(s)
        const firstPlaceholder = Object.keys(ingress.entityMap)[0] ?? '';
        const simulatedReply = firstPlaceholder
            ? `Your request for ${firstPlaceholder} is processed.`
            : 'Your request is processed.';

        const egress = await gateway.egress(simulatedReply, ingress);
        console.log('Egress:', {
            localizedText: egress.localizedText,
            telemetry: egress.egressTelemetry,
        });
    }
}

runDemo().catch(console.error);