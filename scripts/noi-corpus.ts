/** Frozen, illustrative feed arrivals. Titles identify public work. The short descriptions,
 * source assignments, order and preference judgments were authored for this replay. */
import type { ReadingLetter } from "../packages/core/src/brief-ranking.ts";

const records: [string, string, string, string][] = [
  [
    "lab",
    "2203.02155",
    "Training language models to follow instructions with human feedback",
    "A training recipe for aligning responses with human preferences.",
  ],
  [
    "digest",
    "2106.09685",
    "LoRA: Low-Rank Adaptation of Large Language Models",
    "A digest of parameter efficient fine-tuning.",
  ],
  [
    "systems",
    "2308.03688",
    "AgentBench: Evaluating LLMs as Agents",
    "A benchmark for interactive agents across environments.",
  ],
  [
    "community",
    "2305.14314",
    "QLoRA: Efficient Finetuning of Quantized LLMs",
    "A community reading note on memory use in model training.",
  ],
  [
    "systems",
    "2210.03629",
    "ReAct: Synergizing Reasoning and Acting in Language Models",
    "An agent interleaves reasoning and actions on external tools.",
  ],
  [
    "lab",
    "2408.06072",
    "CogVideoX: Text-to-Video Diffusion Models with An Expert Transformer",
    "A video diffusion model for text conditioned generation.",
  ],
  [
    "lab",
    "2305.18290",
    "Direct Preference Optimization: Your Language Model is Secretly a Reward Model",
    "A preference optimization objective using chosen and rejected responses.",
  ],
  [
    "systems",
    "2310.08560",
    "MemGPT: Towards LLMs as Operating Systems",
    "A memory hierarchy gives an agent access to context across conversations.",
  ],
  [
    "digest",
    "2305.18290?utm_source=digest",
    "Direct Preference Optimization: Your Language Model is Secretly a Reward Model",
    "Preference optimization uses paired choices. A reading group discusses the objective.",
  ],
  [
    "community",
    "2004.04906",
    "Dense Passage Retrieval for Open-Domain Question Answering",
    "Two encoders learn representations of questions and evidence passages.",
  ],
  [
    "lab",
    "2412.14167",
    "VideoDPO: Omni-Preference Alignment for Video Diffusion Generation",
    "Preference alignment of video diffusion generation using ranked video pairs.",
  ],
  [
    "systems",
    "2310.06770",
    "SWE-bench: Can Language Models Resolve Real-World GitHub Issues?",
    "An agent benchmark built from real repository issues and tests.",
  ],
  [
    "digest",
    "2412.14167?utm_medium=mail",
    "VideoDPO: Omni-Preference Alignment for Video Diffusion Generation",
    "Video preference alignment for video diffusion generation. A digest of the original paper.",
  ],
  [
    "systems",
    "2303.11366",
    "Reflexion: Language Agents with Verbal Reinforcement Learning",
    "An agent uses feedback and episodic memory from earlier attempts to improve a later trial.",
  ],
  [
    "community",
    "2005.11401",
    "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
    "Retrieve external evidence and condition a language generator on the retrieved passages.",
  ],
  [
    "systems",
    "2302.04761",
    "Toolformer: Language Models Can Teach Themselves to Use Tools",
    "A model learns where to call external tools and use the results.",
  ],
  [
    "lab",
    "2501.13918",
    "Improving Video Generation with Human Feedback",
    "Collect human preference comparisons for video generation and learn a video reward model.",
  ],
  [
    "digest",
    "2501.13918?utm_source=roundup",
    "Improving Video Generation with Human Feedback",
    "A video generation reading group studies human preference feedback for a video reward model.",
  ],
  [
    "lab",
    "2312.06662",
    "Photorealistic Video Generation with Diffusion Models",
    "Diffusion architectures target longer video generation and temporal consistency.",
  ],
  [
    "systems",
    "2304.03442",
    "Generative Agents: Interactive Simulacra of Human Behavior",
    "Each agent stores observations in memory, retrieves experiences and reflects to plan.",
  ],
  [
    "digest",
    "2310.08560?utm_source=roundup",
    "MemGPT: Towards LLMs as Operating Systems",
    "A personal agent memory hierarchy brings older context back into a conversation.",
  ],
  [
    "lab",
    "2402.03300",
    "DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models",
    "Group relative policy optimization trains mathematical reasoning with reward feedback.",
  ],
  [
    "community",
    "2201.11903",
    "Chain-of-Thought Prompting Elicits Reasoning in Large Language Models",
    "Worked examples prompt intermediate reasoning before a final answer.",
  ],
  [
    "systems",
    "2310.11511",
    "Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection",
    "A retrieval model learns when to seek evidence, critique it and generate an answer.",
  ],
  [
    "community",
    "2302.04761?utm_medium=web",
    "Toolformer: Language Models Can Teach Themselves to Use Tools",
    "Discussion of tool calls and how an agent can use external tools.",
  ],
  [
    "digest",
    "2408.06072?utm_source=weekly",
    "CogVideoX: Text-to-Video Diffusion Models with An Expert Transformer",
    "A video diffusion model recap covers generation and memory usage.",
  ],
];

export const arrivals: ReadingLetter[] = records.map(([source, paper, title, body], i) => ({
  id: i + 1,
  sourceId: source,
  sourceName: source,
  title,
  body,
  link: `https://arxiv.org/abs/${paper}`,
  vote: 0,
}));

export interface Reader {
  name: string;
  query: string;
  votes: Record<number, number>;
  grades: Record<string, number>;
}
export const readers: Reader[] = [
  {
    name: "Video alignment",
    query: "video preference generation",
    votes: { 1: 1, 2: -1 },
    grades: { "2412.14167": 3, "2501.13918": 3, "2408.06072": 1, "2312.06662": 1, "2305.18290": 1 },
  },
  {
    name: "Agent memory",
    query: "agent memory",
    votes: { 3: 1, 4: -1 },
    grades: { "2310.08560": 3, "2303.11366": 3, "2304.03442": 3, "2210.03629": 1 },
  },
  {
    name: "Evidence retrieval",
    query: "retrieval evidence",
    votes: { 4: 1, 2: -1 },
    grades: { "2004.04906": 3, "2005.11401": 3, "2310.11511": 3, "2310.08560": 1 },
  },
  {
    name: "Feedback and reward",
    query: "reward feedback optimization",
    votes: { 1: 1, 4: -1 },
    grades: { "2305.18290": 3, "2402.03300": 3, "2501.13918": 2, "2303.11366": 2, "2412.14167": 1 },
  },
];
export const cutoffs = [15, 26];
export const calibrationSize = 4;
