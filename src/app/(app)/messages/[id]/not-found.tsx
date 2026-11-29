import Link from "next/link";

export default function Gone() {
  return (
    <div className="m-auto p-6 text-center text-sm text-slate-500">
      <div className="text-4xl">🫥</div>
      <p className="mt-2">This conversation is gone, or you&apos;re not in it.</p>
      <Link href="/messages" className="mt-3 inline-block text-violet-700">Back to Messages</Link>
    </div>
  );
}
