import 'dotenv/config';
import { mastra } from '../../mastra/index';
import { runMastraWalkthroughWithInput } from "../Phase2/runLangBridgeTest";

async function runMastraWalkthrough() {
  await runMastraWalkthroughWithInput('What is the cut-off time?');
  return;
  
  console.log('=== VAShi Implementation #1: Mastra Framework ===\n');

  // 1. Test BootstrapAgent (11:00 AM Cut-off & 1-to-M Tool Isolation check)
  const bootstrapAgent = mastra.getAgent('bootstrapAgent');
  const cutoffRes = await bootstrapAgent.generate(
    'Check my 11 AM cut-off time and indent exposure'
  );
  console.log('------------------ [BootstrapAgent] -----------------------------');
  console.log('Prompt : Check my 11 AM cut-off time and indent exposure');
  console.log(cutoffRes.text, '\n');
  console.log(cutoffRes.toolResults, '\n');

  // 2. Test GreetingAgent (Session + Time + Customer Profile + Cut-off)
  const greetingAgent = mastra.getAgent('greetingAgent');
  const greetingRes = await greetingAgent.generate(
    'Generate my session greeting for today'
  );
  
  console.log('-------------------- [GreetingAgent] ----------------------------');
  console.log('Generate my session greeting for today');
  console.log(greetingRes.text, '\n');
  console.log(greetingRes.toolResults, '\n');
}

runMastraWalkthrough().catch((err) => {
  console.error('Mastra Walkthrough Error:', err);
  process.exit(1);
})