import { requireUser } from "@/lib/auth";
import { savePost } from "./actions";

export default async function WritePage() {
  await requireUser();
  return (
    <form action={savePost}>
      <input name="slug" placeholder="주소" required />
      <input name="title" placeholder="제목" required />
      <textarea name="content" rows={20} />
      <label><input type="checkbox" name="published" /> 바로 발행</label>
      <button>저장</button>
    </form>
  );
}
