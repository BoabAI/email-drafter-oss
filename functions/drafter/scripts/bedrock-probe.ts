// One tiny Bedrock call to confirm model access: bun functions/drafter/scripts/bedrock-probe.ts [model]
import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";

const model = process.argv[2] ?? "au.anthropic.claude-opus-5";
const client = new AnthropicBedrock({ awsRegion: "ap-southeast-2" });
const response = await client.messages.create({
  model,
  max_tokens: 200,
  output_config: { effort: "low" },
  messages: [{ role: "user", content: "Reply with the single word: ok" }],
});
console.log(model, response.stop_reason, JSON.stringify(response.content.filter((b) => b.type === "text")), JSON.stringify(response.usage));
