export default function SettingsLoading() {
  return (
    <div className="flex flex-1 flex-col overflow-hidden animate-pulse">
      <div className="h-14 border-b border-[#E2E8F0] bg-white" />
      <div className="flex-1 bg-[#F8F9FA] p-4 sm:p-8">
        <div className="mx-auto max-w-4xl flex gap-8">
          <div className="w-48 shrink-0 space-y-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-9 bg-[#E2E8F0] rounded" />
            ))}
          </div>
          <div className="flex-1 space-y-6">
            <div className="bg-white border border-[#E2E8F0] p-6 space-y-4">
              <div className="h-3 w-32 bg-[#E2E8F0] rounded mb-6" />
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 bg-[#E2E8F0] rounded" />
                <div className="space-y-2">
                  <div className="h-3 w-40 bg-[#E2E8F0] rounded" />
                  <div className="h-2.5 w-28 bg-[#E2E8F0] rounded" />
                </div>
              </div>
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-10 bg-[#E2E8F0] rounded" />
              ))}
            </div>
            <div className="bg-white border border-[#E2E8F0] p-6 h-40" />
          </div>
        </div>
      </div>
    </div>
  );
}
