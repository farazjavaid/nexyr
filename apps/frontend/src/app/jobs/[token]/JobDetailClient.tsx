"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { jobsApi, type Job } from "@/lib/api";
import { useAuth } from "@/app/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@iconify/react";

export default function JobDetailClient() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token: authToken } = useAuth();

  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Apply state
  const [alreadyApplied, setAlreadyApplied] = useState(false);
  const [applicationStatus, setApplicationStatus] = useState<string | null>(null);
  const [coverLetter, setCoverLetter] = useState("");
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [applySuccess, setApplySuccess] = useState(false);
  const [showApplyForm, setShowApplyForm] = useState(false);

  // Load job
  useEffect(() => {
    if (!token) return;
    jobsApi.getByToken(token)
      .then((data) => { setJob(data); setLoading(false); })
      .catch(() => { setError("Job not found or no longer available."); setLoading(false); });
  }, [token]);

  // Check if already applied (only when logged in)
  useEffect(() => {
    if (!job || !authToken) return;
    jobsApi.getMyApplication(job.id)
      .then((res) => {
        if (res.applied) {
          setAlreadyApplied(true);
          setApplicationStatus(res.status ?? null);
        }
      })
      .catch(() => {});
  }, [job, authToken]);

  // Check if redirected after login (redirect=apply query param)
  useEffect(() => {
    if (searchParams.get("apply") === "1" && authToken && job) {
      setShowApplyForm(true);
    }
  }, [searchParams, authToken, job]);

  const handleApplyClick = () => {
    if (!authToken) {
      router.push(`/register?redirect=/jobs/${token}?apply=1`);
      return;
    }
    setShowApplyForm(true);
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job) return;
    setApplying(true);
    setApplyError("");
    try {
      await jobsApi.apply(job.id, { coverLetter: coverLetter.trim() || undefined });
      setApplySuccess(true);
      setAlreadyApplied(true);
      setApplicationStatus("applied");
      setShowApplyForm(false);
    } catch (err: unknown) {
      setApplyError(err instanceof Error ? err.message : "Failed to submit application");
    } finally {
      setApplying(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-darkgray flex items-center justify-center">
        <p className="text-darklink text-sm">Loading job details...</p>
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-darkgray flex flex-col items-center justify-center gap-4">
        <Icon icon="solar:danger-circle-line-duotone" className="text-5xl text-red-400" />
        <p className="text-darklink">{error || "Job not found."}</p>
        <Button variant="outline" onClick={() => router.push("/")}>Go Home</Button>
      </div>
    );
  }

  const isClosed = job.status === "closed" || job.status === "draft";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-darkgray py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">

        {/* Header Card */}
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
              {job.organisation.logoUrl ? (
                <img src={job.organisation.logoUrl} alt="logo" className="w-10 h-10 object-contain rounded" />
              ) : (
                <Icon icon="solar:buildings-2-line-duotone" className="text-3xl text-primary" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl font-bold leading-tight">{job.title}</h1>
              <p className="text-sm text-darklink mt-1">{job.organisation.legalName}</p>
              <div className="flex flex-wrap gap-2 mt-3">
                {job.employmentType && (
                  <Badge variant="outline" className="capitalize text-xs">{job.employmentType.replace("-", " ")}</Badge>
                )}
                {job.locationType && (
                  <Badge variant="outline" className="capitalize text-xs">{job.locationType}</Badge>
                )}
                {job.experienceLevel && (
                  <Badge variant="outline" className="capitalize text-xs">{job.experienceLevel} level</Badge>
                )}
                <Badge
                  variant={isClosed ? "secondary" : "default"}
                  className={`capitalize text-xs ${!isClosed ? "bg-green-100 text-green-700" : ""}`}
                >
                  {job.status}
                </Badge>
              </div>
            </div>
          </div>

          {/* Meta info */}
          <div className="flex flex-wrap gap-4 mt-5 pt-5 border-t border-ld text-sm text-darklink">
            {job.location && (
              <span className="flex items-center gap-1.5">
                <Icon icon="solar:map-point-line-duotone" className="text-base" />
                {job.location}
              </span>
            )}
            {(job.salaryMin || job.salaryMax) && (
              <span className="flex items-center gap-1.5">
                <Icon icon="solar:wallet-money-line-duotone" className="text-base" />
                {job.salaryCurrency} {job.salaryMin?.toLocaleString()} {job.salaryMax ? `– ${job.salaryMax.toLocaleString()}` : ""}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Icon icon="solar:calendar-line-duotone" className="text-base" />
              Posted {new Date(job.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Apply Section */}
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6">
          {applySuccess && (
            <div className="flex items-center gap-3 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-lg mb-4">
              <Icon icon="solar:check-circle-line-duotone" className="text-xl text-green-600 dark:text-green-400 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-green-800 dark:text-green-200">Application Submitted!</p>
                <p className="text-xs text-green-700 dark:text-green-300 mt-0.5">The employer will review your application and get back to you.</p>
              </div>
            </div>
          )}

          {alreadyApplied && !applySuccess ? (
            <div className="flex items-center gap-3 p-4 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg">
              <Icon icon="solar:check-circle-line-duotone" className="text-xl text-blue-600 dark:text-blue-400 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">Already Applied</p>
                <p className="text-xs text-blue-700 dark:text-blue-300 mt-0.5">
                  Your application is <span className="capitalize font-medium">{applicationStatus?.replace("_", " ")}</span>.
                </p>
              </div>
            </div>
          ) : isClosed ? (
            <div className="flex items-center gap-3 p-4 bg-gray-50 dark:bg-gray-900/20 border border-gray-200 dark:border-gray-700 rounded-lg">
              <Icon icon="solar:close-circle-line-duotone" className="text-xl text-gray-500 dark:text-gray-400 flex-shrink-0" />
              <p className="text-sm text-gray-600 dark:text-gray-300">This job is no longer accepting applications.</p>
            </div>
          ) : !showApplyForm ? (
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Interested in this role?</p>
                <p className="text-xs text-darklink mt-0.5">
                  {authToken ? "Submit your application below." : "Sign up or log in to apply."}
                </p>
              </div>
              <Button onClick={handleApplyClick} className="rounded-full px-6 gap-2">
                <Icon icon="solar:document-add-line-duotone" className="text-base" />
                Apply Now
              </Button>
            </div>
          ) : (
            <form onSubmit={handleApplySubmit} className="space-y-4">
              <h3 className="text-base font-semibold">Submit Application</h3>
              {applyError && (
                <p className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-700 rounded-lg px-4 py-3">{applyError}</p>
              )}
              <div>
                <label className="block text-sm font-medium mb-2">Cover Letter (optional)</label>
                <textarea
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  className="form-control w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-darkgray border-border resize-none"
                  rows={5}
                  placeholder="Tell the employer why you're a great fit for this role..."
                />
              </div>
              <div className="flex gap-3">
                <Button type="button" variant="outline" onClick={() => setShowApplyForm(false)}>Cancel</Button>
                <Button type="submit" disabled={applying} className="rounded-full px-6">
                  {applying ? "Submitting..." : "Submit Application"}
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Skills */}
        {job.skills.length > 0 && (
          <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6">
            <h2 className="text-base font-semibold mb-3">Required Skills</h2>
            <div className="flex flex-wrap gap-2">
              {job.skills.map((skill) => (
                <span key={skill} className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium">
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Description */}
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6">
          <h2 className="text-base font-semibold mb-3">Job Description</h2>
          <p className="text-sm text-darklink whitespace-pre-wrap leading-relaxed">{job.description}</p>
        </div>

        {/* Requirements */}
        {job.requirements && (
          <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6">
            <h2 className="text-base font-semibold mb-3">Requirements</h2>
            <p className="text-sm text-darklink whitespace-pre-wrap leading-relaxed">{job.requirements}</p>
          </div>
        )}

        {/* Responsibilities */}
        {job.responsibilities && (
          <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6">
            <h2 className="text-base font-semibold mb-3">Responsibilities</h2>
            <p className="text-sm text-darklink whitespace-pre-wrap leading-relaxed">{job.responsibilities}</p>
          </div>
        )}

        {/* Footer */}
        <p className="text-center text-xs text-darklink pb-6">
          Powered by <span className="font-semibold text-primary">Nexyr</span>
        </p>
      </div>
    </div>
  );
}
