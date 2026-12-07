import { Schema, model } from 'mongoose';

// Kept out of the task document so a comment doesn't bump the task version
// and cause a conflict for someone who is editing the task at the same time.
const commentSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    taskId: { type: Schema.Types.ObjectId, ref: 'Task', required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);

commentSchema.index({ taskId: 1, createdAt: 1 });

export const TaskComment = model('TaskComment', commentSchema);
