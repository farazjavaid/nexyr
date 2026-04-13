import type { Metadata } from "next";
import { Suspense } from "react";
import JobDetailClient from "./JobDetailClient";

export const metadata: Metadata = { title: "Job Details — Nexyr" };

export default function JobDetailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-gray-500">Loading...</div>}>
      <JobDetailClient />
    </Suspense>
  );
}
