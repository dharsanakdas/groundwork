import { useToast } from '../../components/Toasts';
import { errorMessage } from '../../api/client';
import { fileSize, refName } from '../../lib/format';
import type { DocumentItem } from '../../types';
import { documentsApi } from './api';
import { UploadForm } from './UploadForm';

export function AttachmentList({ projectId, taskId, attachments }: { projectId: string; taskId: string; attachments: DocumentItem[] }) {
  const toast = useToast();
  const open = (doc: DocumentItem) => documentsApi.open(doc).catch((err) => toast.error("Couldn't open file", errorMessage(err)));

  return (
    <div className="attachments">
      <h4>Attachments</h4>
      {attachments.length === 0 && <p className="muted small">No files attached.</p>}
      <ul>
        {attachments.map((doc) => (
          <li key={doc._id}>
            <button className="link" onClick={() => open(doc)}>
              {doc.title}
            </button>
            <span className="muted small">
              {fileSize(doc.size)} · {refName(doc.uploadedBy)}
            </span>
          </li>
        ))}
      </ul>
      <UploadForm projectId={projectId} taskId={taskId} compact />
    </div>
  );
}
