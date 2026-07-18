import { redirect } from "next/navigation";

/** 실제 UI는 public/index.html — 루트(/)는 그쪽으로 보낸다 */
export default function Home() {
  redirect("/index.html");
}
