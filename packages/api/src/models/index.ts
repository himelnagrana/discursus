import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const opts = {
  timestamps: true,
  versionKey: false,
  toJSON: {
    virtuals: false,
    transform: (_doc: unknown, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      return ret;
    },
  },
} as const;

// ---------- users ----------

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String },
    googleId: { type: String, unique: true, sparse: true },
    avatar: { type: String },
  },
  opts,
);
export const UserModel = model("User", userSchema);
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };

// ---------- participants ----------

const participantSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    role: { type: String, required: true, trim: true },
    bio: { type: String },
    linkedinUrl: { type: String },
    notes: { type: String },
  },
  opts,
);
export const ParticipantModel = model("Participant", participantSchema);

// ---------- conversations ----------

const conversationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true },
    purpose: { type: String, default: "" },
    type: { type: String, enum: ["interview", "meeting", "casual", "other"], default: "interview" },
    status: { type: String, enum: ["draft", "active", "completed"], default: "draft" },
    source: { type: String, enum: ["manual", "import", "live-capture"], default: "manual" },
    sourceTool: { type: String },
    participantIds: [{ type: Schema.Types.ObjectId, ref: "Participant" }],
  },
  opts,
);
conversationSchema.index({ userId: 1, updatedAt: -1 });
export const ConversationModel = model("Conversation", conversationSchema);

// ---------- messages (transcript / Q&A lines) ----------

const messageSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant" },
    speakerLabel: { type: String, required: true, trim: true },
    role: { type: String, enum: ["questioner", "responder", "other"], default: "other" },
    content: { type: String, required: true },
    order: { type: Number, required: true },
    timestamp: { type: String },
  },
  opts,
);
messageSchema.index({ conversationId: 1, order: 1 }, { unique: true });
export const MessageModel = model("Message", messageSchema);

// ---------- analyses ----------

const analysisSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    type: { type: String, enum: ["summary", "sentiment", "insights", "scoring"], required: true },
    model: { type: String, required: true },
    provider: { type: String, required: true },
    result: { type: Schema.Types.Mixed, required: true },
  },
  opts,
);
export const AnalysisModel = model("Analysis", analysisSchema);

// ---------- question templates ----------

const questionTemplateSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true },
    purpose: { type: String, required: true },
    targetRole: { type: String, required: true },
    participantId: { type: Schema.Types.ObjectId, ref: "Participant" },
    questions: [
      {
        order: { type: Number, required: true },
        content: { type: String, required: true },
        category: { type: String },
        expectedAnswer: { type: String },
        _id: false,
      },
    ],
    provider: { type: String, required: true },
    model: { type: String, required: true },
  },
  opts,
);
export const QuestionTemplateModel = model("QuestionTemplate", questionTemplateSchema);
