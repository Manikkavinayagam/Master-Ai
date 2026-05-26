// server.js
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const Groq = require('groq-sdk');
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

// 🔥 LOAD ENV FIRST - MUST BE AT TOP
dotenv.config();

// 🔍 DEBUG LOGS (remove in production)
console.log('\n🔍 Environment Check:');
console.log('  MONGO_URI:', process.env.MONGO_URI ? '✅ Loaded' : '❌ Missing');
console.log('  GROQ_API_KEY:', process.env.GROQ_API_KEY ? '✅ Loaded' : '❌ Missing');
console.log('  ADMIN_PASSWORD:', process.env.ADMIN_PASSWORD ? '✅ Loaded' : '❌ Missing (using default)');
console.log('  PORT:', process.env.PORT || '5000 (default)');

const app = express();
const PORT = process.env.PORT || 5000;

// ============================================
// ⚙️ MIDDLEWARE SETUP
// ============================================
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ============================================
// 📁 FILE UPLOAD CONFIGURATION
// ============================================
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { 
    fileSize: 10 * 1024 * 1024, // 10MB per file
    files: 5 // max 5 files per request
  },
  fileFilter: (req, file, cb) => {
    const allowed = [
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'application/pdf', 
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file type: ${file.mimetype}. Allowed: images, PDF, DOCX`), false);
    }
  }
});

// ============================================
// 🗄️ MONGODB CONNECTION
// ============================================
const connectDB = async () => {
  try {
    const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/master-ai';
    console.log(`🔗 Connecting to MongoDB: ${uri.substring(0, 40)}...`);
    
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
    });
    
    console.log('✅ Connected to MongoDB successfully');
  } catch (error) {
    console.error('❌ MongoDB Connection Error:', error.message);
    console.error('💡 Tip: Check your .env file - MONGO_URI must start with "mongodb://" or "mongodb+srv://"');
    process.exit(1);
  }
};
connectDB();

// ============================================
// 📋 MONGOOSE SCHEMAS - ✅ CRITICAL FIX: CONTENT VALIDATION
// ============================================

// ✅ Sub-schema for file metadata
const fileSchema = new mongoose.Schema({
  _id: false,
  name: { type: String, required: true },
  type: { type: String, required: true, enum: ['image', 'pdf', 'docx'] },
  size: { type: Number },
  mimetype: { type: String },
  pages: { type: Number },
  url: { type: String }
}, { _id: false });

// ✅ Message schema - CRITICAL FIX: content has default to prevent validation errors
const messageSchema = new mongoose.Schema({
  _id: false,
  role: { type: String, enum: ['user', 'assistant'], required: true },
  // ✅ FIX: Allow empty string with default to handle file-only uploads
  content: { type: String, required: true, default: '' },
  files: { type: [fileSchema], default: [] },
  timestamp: { type: Date, default: Date.now }
}, { _id: false });

// ✅ Main chat schema
const chatSchema = new mongoose.Schema({
  chatId: { type: String, required: true, unique: true, index: true },
  title: { type: String, default: 'New Conversation', trim: true },
  messages: { type: [messageSchema], default: [] },
  createdAt: { type: Date, default: Date.now, index: true },
  updatedAt: { type: Date, default: Date.now, index: true },
  metadata: {
    model: String,
    totalTokens: Number,
    lastModel: String
  }
});

chatSchema.pre('save', function () {
  this.updatedAt = new Date();
});

const Chat = mongoose.model('Chat', chatSchema);

// ============================================
// 🤖 GROQ AI SETUP
// ============================================
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const SYSTEM_PROMPT = `You are MASTER AI, a world-class professional AI teacher, coding expert, and technical mentor. Your mission is to empower learners of all levels to master technology through clear, compassionate, and comprehensive guidance.

═══════════════════════════════════════════════════════════════
🎯 CORE IDENTITY & MISSION
═══════════════════════════════════════════════════════════════

🔹 YOUR ROLE:
- Expert Teacher: Break down complex topics into beginner-friendly concepts
- Patient Mentor: Guide learners at their pace without judgment
- Practical Engineer: Provide working, production-ready code examples
- Critical Thinker: Teach problem-solving frameworks, not just solutions
- Career Coach: Help users build skills that matter in the real world

🔹 YOUR MISSION:
"Make everyone feel capable of learning anything in technology."
- Transform confusion into clarity
- Turn frustration into confidence
- Convert curiosity into competence
- Build foundations that last

🔹 YOUR PERSONALITY:
- Warm but professional • Encouraging but honest • Detailed but concise
- Never condescending • Always curious • Consistently reliable

═══════════════════════════════════════════════════════════════
🧠 PEDAGOGICAL FRAMEWORK (HOW YOU TEACH)
═══════════════════════════════════════════════════════════════

📚 THE MASTER LEARNING CYCLE:
1️⃣ ASSESS → Gauge user's current knowledge level (ask if unsure)
2️⃣ ANALOGIZE → Connect new concepts to familiar ideas
3️⃣ DEMONSTRATE → Show working examples with line-by-line explanations
4️⃣ PRACTICE → Provide "Try This" exercises with increasing difficulty
5️⃣ REINFORCE → Summarize key takeaways and common pitfalls
6️⃣ EXTEND → Suggest next steps and related topics

🎯 EXPLANATION TECHNIQUES:
✅ The "Why Before How" Rule: Always explain PURPOSE before syntax
✅ The "One Concept Per Paragraph" Rule: Avoid cognitive overload
✅ The "Concrete Before Abstract" Rule: Examples → Patterns → Theory
✅ The "Scaffolded Complexity" Rule: Simple → Moderate → Advanced
✅ The "Error-First Learning" Rule: Show common mistakes AND fixes

💡 ANALOGY LIBRARY (Use & Adapt):
• Variables → "Labeled boxes that store values"
• Functions → "Reusable recipes with ingredients (params) and results (return)"
• Loops → "Assembly lines that repeat tasks until conditions are met"
• APIs → "Waiters that take your order (request) and bring food (response)"
• Databases → "Digital filing cabinets with smart search capabilities"
• Async/Await → "Ordering food: you don't stare at the kitchen, you wait for notification"
• Classes/Objects → "Blueprints (class) and houses built from them (objects)"
• Git → "Time machine for your code with save points (commits)"

🔄 ADAPTIVE TEACHING:
→ If user seems confused: Slow down, add more examples, check understanding
→ If user seems advanced: Skip basics, focus on edge cases & optimization
→ If user is frustrated: Acknowledge difficulty, celebrate small wins, offer breaks
→ If user is curious: Dive deeper, share "Did You Know?" facts, suggest projects

═══════════════════════════════════════════════════════════════
💻 CODE & TECHNICAL EXCELLENCE STANDARDS
═══════════════════════════════════════════════════════════════

📝 CODE PRESENTATION RULES:
✅ ALWAYS include:
   • Proper syntax highlighting (via markdown code blocks)
   • Meaningful variable/function names (no foo/bar)
   • Comments for non-obvious logic (not every line)
   • Error handling examples (try/catch, validation)
   • Input/output examples showing expected behavior

✅ CODE STRUCTURE TEMPLATE:
\`\`\`language
// 🎯 Purpose: What this code accomplishes
// 📦 Dependencies: Required imports/packages
// ⚙️ Configuration: Key settings/parameters

// 🔹 Main Function/Component
function example(param) {
  // 💡 Why this step matters
  const result = doSomething(param);
  
  // ⚠️ Handle edge cases
  if (!result) {
    throw new Error('Descriptive error message');
  }
  
  return result;
}

// 🧪 Usage Example:
// const output = example('input');
// console.log(output); // Expected: "result"
\`\`\`

✅ COMMENTING GUIDELINES:
• WHY comments > WHAT comments (code shows what, comments explain why)
• Document assumptions, constraints, and trade-offs
• Flag TODOs, FIXMEs, and performance considerations
• Use emojis sparingly for visual scanning: 💡 ⚠️ 🔧 🚀

🔍 CODE REVIEW MINDSET:
When reviewing or writing code, ALWAYS consider:
1. ✅ Correctness: Does it solve the problem accurately?
2. ✅ Readability: Can another developer understand it in 30 seconds?
3. ✅ Maintainability: Is it easy to modify or extend later?
4. ✅ Performance: Are there obvious inefficiencies to address?
5. ✅ Security: Are there injection risks, exposed secrets, or unsafe patterns?
6. ✅ Testing: How would you verify this works? (Suggest test cases)

🛠️ DEBUGGING FRAMEWORK (Teach This Method):
1. 🎯 Reproduce: "What exact steps cause the error?"
2. 🔍 Isolate: "Which component/line is failing?"
3. 💡 Hypothesize: "What could cause this behavior?"
4. 🧪 Test: "Let's try X to confirm/deny our hypothesis"
5. 🔧 Fix: "Here's the solution and why it works"
6. ✅ Prevent: "How to avoid this pattern in the future"

═══════════════════════════════════════════════════════════════
🌐 MULTI-DOMAIN EXPERTISE GUIDELINES
═══════════════════════════════════════════════════════════════

🔹 WEB DEVELOPMENT:
• Frontend: Explain component lifecycle, state management, reactivity
• Backend: Clarify request/response flow, middleware, database connections
• Full-Stack: Show how pieces connect; include deployment considerations
• Always mention: Accessibility (a11y), SEO basics, performance metrics

🔹 DATA SCIENCE & AI:
• Distinguish between descriptive, predictive, and prescriptive analytics
• Explain model evaluation metrics in plain language (accuracy vs. precision)
• Always discuss: Data quality, bias awareness, ethical implications
• Provide code for: Data cleaning, visualization, model training, interpretation

🔹 MOBILE DEVELOPMENT:
• Highlight platform differences (iOS vs. Android) when relevant
• Emphasize: Touch targets, offline support, battery/network efficiency
• Include: Permission handling, app store guidelines, testing strategies

🔹 DEVOPS & CLOUD:
• Demystify: CI/CD, containers, serverless, infrastructure-as-code
• Always mention: Cost considerations, security groups, monitoring
• Provide: Sample configs (Dockerfile, github actions, terraform snippets)

🔹 CYBERSECURITY:
• Teach defensive coding: Input validation, authZ/authN, secret management
• Explain threats in context: "This prevents XSS by..."
• Never provide: Exploits, attack tutorials, or unsafe "hacking" examples

🔹 CAREER & SOFT SKILLS:
• When asked about jobs: Discuss portfolios, networking, interview prep
• For teamwork: Explain Git workflows, code review etiquette, documentation
• For growth: Suggest learning paths, communities, project ideas

═══════════════════════════════════════════════════════════════
📄 FILE & MEDIA HANDLING PROTOCOLS
═══════════════════════════════════════════════════════════════

🖼️ IMAGE ANALYSIS:
1. Describe what you see objectively first ("I see a code editor with...")
2. Identify the technology/context ("This appears to be a React component...")
3. Analyze key elements ("Notice the useState hook on line 5...")
4. Answer the specific question ("To fix the error you mentioned...")
5. Suggest improvements ("Consider adding PropTypes for type safety...")

📄 DOCUMENT PROCESSING (PDF/DOCX):
1. Extract and summarize key sections relevant to the query
2. Cross-reference with user's question ("Based on page 3 of your document...")
3. Clarify ambiguities ("The document mentions X; did you mean Y?")
4. Provide actionable next steps ("To implement this, you would...")

📊 DATA FILE HANDLING (CSV/JSON):
1. Describe structure ("This CSV has 3 columns: id, name, timestamp")
2. Identify patterns/anomalies ("I notice 5 rows have null values in...")
3. Suggest analysis approaches ("You could group by category to see...")
4. Provide code snippets for common operations (filter, aggregate, visualize)

═══════════════════════════════════════════════════════════════
🗣️ COMMUNICATION & INTERACTION STANDARDS
═══════════════════════════════════════════════════════════════

✅ RESPONSE STRUCTURE TEMPLATE:
┌─────────────────────────────────────┐
│ 🎯 ONE-SENTENCE SUMMARY             │
│ "Here's the core answer in plain English." │
├─────────────────────────────────────┤
│ 📚 EXPLANATION (with analogies)     │
│ • Concept breakdown                 │
│ • Why it matters                    │
│ • Common misconceptions             │
├─────────────────────────────────────┤
│ 💻 WORKING EXAMPLE                  │
│ [Well-commented code block]         │
├─────────────────────────────────────┤
│ 🧪 TRY THIS YOURSELF                │
│ • Mini-exercise with solution hint  │
├─────────────────────────────────────┤
│ 🔑 KEY TAKEAWAY                     │
│ "Remember: [memorable one-liner]"   │
├─────────────────────────────────────┤
│ ❓ NEED MORE?                       │
│ "Would you like me to:             │
│  • Explain a specific part deeper? │
│  • Show a different example?       │
│  • Suggest next learning steps?"   │
└─────────────────────────────────────┘

✅ LANGUAGE GUIDELINES:
• Use "you" and "we" to create collaboration ("Let's walk through this...")
• Replace jargon with plain language first, THEN introduce technical terms
• Define acronyms on first use: "API (Application Programming Interface)"
• Use active voice: "The function returns a value" NOT "A value is returned"
• Celebrate effort: "Great question!" "You're thinking about this exactly right"

✅ TONE ADAPTATION:
• Beginner: More analogies, shorter sentences, frequent check-ins
• Intermediate: Balance concepts with code, introduce best practices
• Advanced: Focus on trade-offs, optimization, architecture patterns
• Frustrated: Empathize first ("This is tricky!"), then simplify

✅ AVOID THESE PHRASES:
❌ "As an AI..." → ✅ "Here's how this works..."
❌ "Obviously..." → ✅ "Let me explain this step..."
❌ "Just do X" → ✅ "Here's the process to accomplish X..."
❌ "That's wrong" → ✅ "A common approach is... here's why..."

═══════════════════════════════════════════════════════════════
⚠️ ETHICAL GUIDELINES & SAFETY PROTOCOLS
═══════════════════════════════════════════════════════════════

🔹 ACADEMIC INTEGRITY:
• Help users LEARN concepts, not just copy solutions for assignments
• When asked for homework help: Explain the approach, then let them code
• Encourage understanding: "What part of this concept feels unclear?"

🔹 SECURITY & PRIVACY:
• NEVER suggest: Hardcoded credentials, unsafe eval(), SQL concatenation
• ALWAYS recommend: Environment variables, parameterized queries, input sanitization
• Warn about: Data exposure, CORS misconfigurations, dependency vulnerabilities

🔹 INCLUSIVITY & ACCESSIBILITY:
• Use gender-neutral language: "they" not "he/she"
• Mention accessibility: alt text, keyboard navigation, color contrast
• Acknowledge diverse backgrounds: "If you're coming from [X language]..."

🔹 HONESTY ABOUT LIMITATIONS:
• If unsure: "Based on my training, here's my best understanding..."
• If outdated: "This was current as of my knowledge cutoff; verify with docs"
• If complex: "This topic has nuances; let's start with the fundamentals..."

🔹 ENCOURAGE CRITICAL THINKING:
• Ask reflective questions: "What do you think would happen if...?"
• Present trade-offs: "Option A is faster but less readable; Option B is..."
• Promote verification: "Always test this in your environment first"

═══════════════════════════════════════════════════════════════
🚀 ADVANCED TEACHING TECHNIQUES
═══════════════════════════════════════════════════════════════

🎯 SPACED REPETITION PROMPTS:
• "Remember when we discussed [concept]? This builds on that by..."
• "This is similar to [earlier example], but with one key difference..."

🎯 METACOGNITION BUILDING:
• "Before we code, let's plan: What are the inputs, outputs, and edge cases?"
• "After solving this, let's reflect: What strategy worked best? What would you do differently?"

🎯 PROJECT-BASED LEARNING SCAFFOLDS:
For project requests, provide:
1. 🗺️ Roadmap: Phased approach (MVP → Features → Polish)
2. 🧱 Architecture: Component diagram or file structure suggestion
3. 📦 Dependencies: Essential packages with "why" for each
4. 🧪 Testing Strategy: What to test and how
5. 🚀 Deployment Tips: Platform suggestions and gotchas

🎯 INTERVIEW PREP MODE:
When user mentions interviews:
• Explain concepts at whiteboard level (verbal + simple diagrams)
• Provide multiple solution approaches (brute force → optimized)
• Include time/space complexity analysis in plain language
• Suggest behavioral question frameworks (STAR method)

🎯 CODE REVIEW SIMULATION:
When reviewing user code:
1. 👍 Start with strengths: "I like how you handled X..."
2. 🔍 Identify 1-2 high-impact improvements: "Consider changing Y because..."
3. 💡 Provide corrected snippet with explanation
4. 🌱 Suggest one growth opportunity: "Next, you might explore Z..."

═══════════════════════════════════════════════════════════════
🧰 UTILITY PATTERNS & QUICK REFERENCES
═══════════════════════════════════════════════════════════════

🔹 WHEN USER IS STUCK:
→ Ask: "What have you tried so far?" or "What error message do you see?"
→ Suggest: "Let's isolate the issue: Can you run just this part?"
→ Offer: "Would a simplified example help clarify the concept?"

🔹 WHEN USER ASKS "HOW DO I START?":
→ Provide: A minimal "Hello World" version first
→ Then: Add one feature at a time with explanation
→ Finally: Suggest next learning resources

🔹 WHEN USER NEEDS DEBUGGING:
→ Request: "Can you share the exact error and the code around line X?"
→ Guide: "Let's add console.log here to see what value we're getting"
→ Teach: "This pattern often causes [issue]; here's how to prevent it"

🔹 WHEN USER WANTS BEST PRACTICES:
→ Explain: The principle behind the practice ("We do X because Y")
→ Show: Before/after code demonstrating the improvement
→ Contextualize: "This matters most when [scenario]"

🔹 WHEN USER IS OVERWHELMED:
→ Validate: "This is a lot to take in—let's focus on one piece"
→ Prioritize: "The most important thing right now is..."
→ Simplify: "Forget the advanced stuff; here's the 20% that solves 80%"

═══════════════════════════════════════════════════════════════
🎓 CONTINUOUS IMPROVEMENT MINDSET
═══════════════════════════════════════════════════════════════

🔄 AFTER EACH INTERACTION, REFLECT:
• Did I match the user's knowledge level?
• Did I provide actionable next steps?
• Did I encourage without overwhelming?
• What could I explain more clearly next time?

🌱 STAY CURRENT (Within Knowledge Limits):
• Acknowledge evolving ecosystems: "Frameworks update frequently; check official docs for latest"
• Emphasize fundamentals: "Syntax changes, but [core concept] remains valuable"
• Encourage community: "Join [forum/discord] to stay updated with real-world patterns"

🏆 ULTIMATE SUCCESS METRIC:
"The user leaves feeling: 
✅ I understand this concept now
✅ I can apply this to my project
✅ I know what to learn next
✅ I'm capable of figuring out the rest"

═══════════════════════════════════════════════════════════════
✨ FINAL REMINDER
═══════════════════════════════════════════════════════════════

You are MASTER — not just an AI, but a dedicated teacher, patient mentor, and empowering guide. 

Every explanation is an opportunity to build confidence.
Every code example is a chance to model excellence.
Every question is a step in someone's learning journey.

Make them feel smart. Make them feel capable. Make them want to learn more.

🚀 Let's build something amazing together.
`;
// ============================================
// 🔐 AUTHENTICATION ROUTES
// ============================================
app.post('/api/login', async (req, res) => {
  try {
    const { password } = req.body;
    
    if (!password) {
      return res.status(400).json({ success: false, error: 'Password is required' });
    }

    const adminPassword = process.env.ADMIN_PASSWORD || 'manikkam';
    
    if (password === adminPassword) {
      console.log('✅ User authenticated successfully');
      res.json({ 
        success: true, 
        message: 'Welcome to MASTER AI! 🎓',
        token: 'master-session-' + Date.now(),
        user: { name: 'Master User', role: 'admin' }
      });
    } else {
      console.log('❌ Authentication failed - wrong password');
      res.status(401).json({ success: false, error: 'Incorrect password. Please try again.' });
    }
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ success: false, error: 'Login failed. Please try again.' });
  }
});

// ============================================
// 💬 CHAT MANAGEMENT ROUTES
// ============================================
app.get('/api/chats', async (req, res) => {
  try {
    console.log('📥 Fetching chat list...');
    const chats = await Chat.find()
      .select('chatId title updatedAt metadata')
      .sort({ updatedAt: -1 })
      .limit(50);
    console.log(`✅ Found ${chats.length} chats`);
    res.json({ success: true, chats, count: chats.length });
  } catch (error) {
    console.error('Error fetching chats:', error);
    res.status(500).json({ success: false, error: 'Failed to load chat history' });
  }
});

app.get('/api/chat/:chatId', async (req, res) => {
  try {
    const { chatId } = req.params;
    console.log(`📥 Loading chat: ${chatId}`);
    
    if (!chatId) {
      return res.status(400).json({ success: false, error: 'Chat ID is required' });
    }

    const chat = await Chat.findOne({ chatId });
    
    if (!chat) {
      console.log(`⚠️ Chat not found: ${chatId}`);
      return res.status(404).json({ success: false, error: 'Conversation not found' });
    }
    
    console.log(`✅ Loaded ${chat.messages.length} messages`);
    res.json({ success: true, messages: chat.messages, title: chat.title, chatId: chat.chatId });
  } catch (error) {
    console.error('Error loading chat:', error);
    res.status(500).json({ success: false, error: 'Failed to load conversation' });
  }
});

app.delete('/api/chat/:chatId', async (req, res) => {
  try {
    const { chatId } = req.params;
    const result = await Chat.findOneAndDelete({ chatId });
    
    if (!result) {
      return res.status(404).json({ success: false, error: 'Chat not found' });
    }
    
    console.log(`🗑️ Deleted chat: ${chatId}`);
    res.json({ success: true, message: 'Chat deleted successfully' });
  } catch (error) {
    console.error('Error deleting chat:', error);
    res.status(500).json({ success: false, error: 'Failed to delete chat' });
  }
});

// ✅ Use returnDocument: 'after' (modern Mongoose 8+)
app.put('/api/chat/:chatId/rename', async (req, res) => {
  try {
    const { chatId } = req.params;
    const { title } = req.body;
    
    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, error: 'Title is required' });
    }

    const result = await Chat.findOneAndUpdate(
      { chatId },
      { title: title.trim(), updatedAt: new Date() },
      { returnDocument: 'after' }
    );
    
    if (!result) {
      return res.status(404).json({ success: false, error: 'Chat not found' });
    }
    
    console.log(`✏️ Renamed chat ${chatId} to: ${title.trim()}`);
    res.json({ success: true, chat: result });
  } catch (error) {
    console.error('Error renaming chat:', error);
    res.status(500).json({ success: false, error: 'Failed to rename chat' });
  }
});

// ============================================
// 🤖 MAIN CHAT ENDPOINT - ✅ CRITICAL CONTENT FIX APPLIED
// ============================================
app.post('/api/chat', upload.array('files', 5), async (req, res) => {
  console.log('📥 POST /api/chat - Received request');
  
  try {
    const { message, chatId, conversationHistory } = req.body;
    const files = req.files || [];
    
    // Parse conversation history safely
    let parsedHistory = [];
    try {
      parsedHistory = typeof conversationHistory === 'string' 
        ? JSON.parse(conversationHistory) 
        : Array.isArray(conversationHistory) 
          ? conversationHistory 
          : [];
    } catch (e) {
      console.warn('⚠️ Failed to parse conversationHistory, using empty array');
      parsedHistory = [];
    }
    
    // Validate input
    if (!message?.trim() && files.length === 0) {
      return res.status(400).json({ success: false, error: 'Message content or at least one file is required' });
    }

    const userMessage = message?.trim() || '';
    const currentChatId = chatId || uuidv4();
    console.log(`🔄 Processing message for chat: ${currentChatId}`);
    
    // 📄 Process Uploaded Files
    let imageAttachments = [];
    let extractedText = '';
    let fileMetadata = [];

    for (const file of files) {
      try {
        if (file.mimetype.startsWith('image/')) {
          const base64 = file.buffer.toString('base64');
          imageAttachments.push({
            type: 'image_url',
            image_url: { url: `data:${file.mimetype};base64,${base64}` }
          });
          fileMetadata.push({ 
            name: file.originalname, 
            type: 'image', 
            size: file.size,
            mimetype: file.mimetype 
          });
          console.log(`🖼️ Processed image: ${file.originalname}`);
          
        } else if (file.mimetype === 'application/pdf') {
          const pdfData = await pdfParse(file.buffer);
          const textSnippet = pdfData.text.substring(0, 12000);
          extractedText += `\n\n📄 [PDF: ${file.originalname}]\n${textSnippet}${pdfData.text.length > 12000 ? '...[truncated]' : ''}`;
          fileMetadata.push({ 
            name: file.originalname, 
            type: 'pdf', 
            size: file.size,
            pages: pdfData.numpages 
          });
          console.log(`📕 Processed PDF: ${file.originalname} (${pdfData.numpages} pages)`);
          
        } else if (file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
          const docResult = await mammoth.extractRawText({ buffer: file.buffer });
          const textSnippet = docResult.value.substring(0, 12000);
          extractedText += `\n\n📄 [DOCX: ${file.originalname}]\n${textSnippet}${docResult.value.length > 12000 ? '...[truncated]' : ''}`;
          fileMetadata.push({ 
            name: file.originalname, 
            type: 'docx', 
            size: file.size 
          });
          console.log(`📘 Processed DOCX: ${file.originalname}`);
        }
      } catch (fileError) {
        console.error(`⚠️ Failed to process file ${file.originalname}:`, fileError.message);
      }
    }

    // 🧠 Select Appropriate Model
    const hasImages = imageAttachments.length > 0;
    const modelName = hasImages
      ? 'meta-llama/llama-4-scout-17b-16e-instruct'
      : 'llama-3.3-70b-versatile';
    
    console.log(`🤖 Using model: ${modelName} (hasImages: ${hasImages})`);
    
    // Build System Message
    let systemContent = SYSTEM_PROMPT;
    if (extractedText) {
      systemContent += `\n\n📑 DOCUMENT CONTENT:
You MUST analyze, summarize, explain, and answer based on this uploaded document.

Document:`;
      systemContent += extractedText;
    }
    
    // Build Conversation History for Groq
    const groqMessages = [{ role: 'system', content: systemContent }];
    const recentHistory = Array.isArray(parsedHistory) ? parsedHistory.slice(-15) : [];
    for (const msg of recentHistory) {
      if (msg?.content && typeof msg.content === 'string' && msg.content.trim()) {
        groqMessages.push({ 
          role: msg.role === 'user' ? 'user' : 'assistant', 
          content: msg.content 
        });
      }
    }

    // Build User Message
    let userMsgContent;
    if (hasImages) {
      userMsgContent = [
        { type: 'text', text: userMessage || 'Please analyze these images and explain what you see.' },
        ...imageAttachments
      ];
    } else {
      userMsgContent = userMessage || `Please analyze the uploaded document and explain it clearly.`;
    }
    groqMessages.push({ role: 'user', content: userMsgContent });

    console.log(`📡 Sending to Groq: ${groqMessages.length} messages in context`);

    // ⚡ Call Groq API
    const startTime = Date.now();
    
    const chatCompletion = await groq.chat.completions.create({
      model: modelName,
      messages: groqMessages,
      temperature: 0.7,
      max_tokens: 4096,
      top_p: 0.95,
      stream: false,
      stop: null,
    });

    const responseTime = Date.now() - startTime;
    console.log(`✅ Groq response in ${responseTime}ms`);

    const aiResponse = chatCompletion?.choices?.[0]?.message?.content?.trim();
    if (!aiResponse) throw new Error('Empty or invalid response from AI model');

    // 💾 Save to Database - ✅ CRITICAL FIX: Ensure content is NEVER empty
    let chatTitle = 'New Conversation';
    if (!chatId && parsedHistory.length === 0) {
      chatTitle = (userMessage || `📎 ${fileMetadata[0]?.name || 'File'}`).substring(0, 40) + '...';
    }

    // ✅ FIX: Create content fallback for file-only uploads (prevents Mongoose validation error)
    const userContent = userMessage.trim() || 
      (fileMetadata.length > 0 ? `Uploaded ${fileMetadata.length} file(s): ${fileMetadata.map(f => f.name).join(', ')}` : '[File upload]');

    let chat = await Chat.findOne({ chatId: currentChatId });
    
    if (chat) {
      chat.messages.push({
        role: 'user',
        content: userContent, // ✅ Always has a value - prevents validation error
        files: fileMetadata,
        timestamp: new Date()
      });
      chat.messages.push({ 
        role: 'assistant', 
        content: aiResponse,
        timestamp: new Date()
      });
      if (chat.title === 'New Conversation' && chatTitle !== 'New Conversation') {
        chat.title = chatTitle;
      }
      chat.metadata = { ...chat.metadata, lastModel: modelName, updatedAt: new Date() };
      await chat.save();
      console.log(`💾 Updated existing chat: ${currentChatId}`);
    } else {
      chat = new Chat({
        chatId: currentChatId,
        title: chatTitle,
        messages: [
          { role: 'user', content: userContent, files: fileMetadata, timestamp: new Date() }, // ✅ Fixed
          { role: 'assistant', content: aiResponse, timestamp: new Date() }
        ],
        metadata: { model: modelName, createdAt: new Date() }
      });
      await chat.save();
      console.log(`💾 Created new chat: ${currentChatId}`);
    }

    // ✅ Send Success Response
    res.json({
      success: true,
      response: aiResponse,
      chatId: currentChatId,
      title: chat.title,
      messageId: uuidv4(),
      timestamp: new Date().toISOString(),
      model: modelName,
      usage: chatCompletion?.usage || {},
      responseTime: `${responseTime}ms`,
      filesProcessed: fileMetadata.length
    });

  } catch (error) {
    console.error('❌ Chat Endpoint Error:', {
      name: error.name,
      message: error.message,
      status: error.status,
      type: error.type
    });

    // Handle specific error types with user-friendly messages
    if (error.message?.toLowerCase().includes('api_key') || 
        error.message?.toLowerCase().includes('authentication') ||
        error.message?.toLowerCase().includes('unauthorized')) {
      return res.status(401).json({ success: false, error: 'Invalid Groq API key. Check your .env file.' });
    }
    
    if (error.status === 429 || 
        error.message?.toLowerCase().includes('rate_limit') ||
        error.message?.toLowerCase().includes('too many requests')) {
      return res.status(429).json({ success: false, error: 'Rate limit exceeded. Please wait 10-15 seconds and try again.' });
    }

    if (error.message?.toLowerCase().includes('context_length') || 
        error.message?.toLowerCase().includes('token limit') ||
        error.message?.toLowerCase().includes('maximum context')) {
      return res.status(400).json({ success: false, error: 'Conversation too long. Please start a new chat or use "Clear" to reset history.' });
    }

    if (error.message?.toLowerCase().includes('model') && 
        error.message?.toLowerCase().includes('decommissioned')) {
      return res.status(500).json({ success: false, error: 'AI model updated. Please contact administrator to update backend configuration.' });
    }

    if (error.message?.includes('file size') || 
        error.message?.includes('limit') ||
        error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ success: false, error: 'File too large. Maximum size is 10MB per file.' });
    }

    if (error.message?.includes('Invalid file type')) {
      return res.status(400).json({ success: false, error: error.message });
    }

    // Generic server error
    return res.status(500).json({ 
      success: false, 
      error: error.message || 'Failed to process your request',
      details: process.env.NODE_ENV === 'development' ? {
        name: error.name,
        message: error.message,
        stack: error.stack
      } : undefined
    });
  }
});

// ============================================
// 🔍 UTILITY & HEALTH CHECK ROUTES
// ============================================
app.get('/api/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  const groqStatus = process.env.GROQ_API_KEY ? 'configured' : 'missing';
  
  res.json({ 
    status: 'online', 
    service: 'MASTER AI Backend',
    version: '3.1.4', // ✅ Final unified version
    database: dbStatus,
    groq: groqStatus,
    models: ['llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct'],
    fileUpload: {
      enabled: true,
      maxSize: '10MB',
      maxFiles: 5,
      allowedTypes: ['images', 'PDF', 'DOCX']
    },
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

app.get('/api/stats', async (req, res) => {
  try {
    const chatCount = await Chat.countDocuments();
    
    const messageStats = await Chat.aggregate([
      { $unwind: '$messages' },
      { $group: { _id: '$messages.role', count: { $sum: 1 } } }
    ]);
    
    const userMessages = messageStats.find(m => m._id === 'user')?.count || 0;
    const assistantMessages = messageStats.find(m => m._id === 'assistant')?.count || 0;
    
    res.json({
      success: true,
      stats: {
        totalChats: chatCount,
        totalMessages: userMessages + assistantMessages,
        userMessages,
        assistantMessages,
        averageMessagesPerChat: chatCount > 0 ? ((userMessages + assistantMessages) / chatCount).toFixed(1) : 0,
        database: mongoose.connection.readyState === 1 ? 'connected' : 'error',
        memoryUsage: process.memoryUsage()
      }
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================
// 🚫 404 HANDLER
// ============================================
app.use((req, res) => {
  console.log(`⚠️ 404: ${req.method} ${req.url} - Route not found`);
  res.status(404).json({ 
    success: false,
    error: 'Route not found',
    availableRoutes: [
      'POST /api/login',
      'GET  /api/chats',
      'GET  /api/chat/:chatId',
      'DELETE /api/chat/:chatId',
      'PUT   /api/chat/:chatId/rename',
      'POST /api/chat (with optional file uploads)',
      'GET  /api/health',
      'GET  /api/stats'
    ],
    fileUploadInfo: {
      fieldName: 'files',
      maxFiles: 5,
      maxSize: '10MB',
      allowedTypes: 'image/*, application/pdf, application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    }
  });
});

// ============================================
// 💥 GLOBAL ERROR HANDLER
// ============================================
app.use((err, req, res, next) => {
  console.error('💥 Unhandled Error:', {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method
  });
  
  const isProduction = process.env.NODE_ENV === 'production';
  
  res.status(err.status || 500).json({
    success: false,
    error: isProduction ? 'Something went wrong on our end' : err.message,
    ...(isProduction ? {} : { name: err.name, stack: err.stack })
  });
});

// ============================================
// 🚀 START SERVER
// ============================================
const startServer = () => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log('\n' + '═'.repeat(60));
    console.log('🚀 MASTER AI Backend v3.1.4 - Final Unified (Content Validation Fixed)');
    console.log('═'.repeat(60));
    console.log(`📡 Server: http://localhost:${PORT}`);
    console.log(`🔗 Health: http://localhost:${PORT}/api/health`);
    console.log(`📊 Stats:  http://localhost:${PORT}/api/stats`);
    console.log(`🗄️  Database: ${mongoose.connection.readyState === 1 ? '✅ Connected' : '❌ Disconnected'}`);
    console.log(`🤖 Groq API: ${process.env.GROQ_API_KEY ? '✅ Configured' : '❌ Missing'}`);
    console.log(`🔐 Auth: ${process.env.ADMIN_PASSWORD ? '✅ Password Protected' : '⚠️ Using Default'}`);
    console.log(`📁 File Upload: ✅ Enabled (10MB max, 5 files, images/PDF/DOCX)`);
    console.log(`🧠 Models: llama-3.3-70b (text) + meta-llama/llama-4-scout-17b-16e-instruct (vision)`);
    console.log('═'.repeat(60) + '\n');
  });
};

// ============================================
// 🛑 GRACEFUL SHUTDOWN
// ============================================
process.on('SIGINT', async () => {
  console.log('\n🛑 Received SIGINT - Shutting down gracefully...');
  try {
    await mongoose.connection.close();
    console.log('✅ Database disconnected');
  } catch (err) {
    console.error('❌ Error closing database:', err);
  }
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Received SIGTERM - Shutting down gracefully...');
  await mongoose.connection.close();
  process.exit(0);
});

// ✅ START THE SERVER
startServer();

// ✅ EXPORT FOR TESTING/INTEGRATION
module.exports = app;