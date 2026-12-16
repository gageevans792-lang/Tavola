export default function TaxLoading() {
  return (
    <div className="flex flex-1 flex-col overflow-hidden animate-pulse">
      <div className="h-14 border-b border-[#E2E8F0] bg-white" />
      <div className="flex-1 bg-[#F8F9FA] p-4 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-[#E2E8F0] border border-[#E2E8F0]">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="bg-white px-6 py-5">
              <div className="h-2.5 w-24 bg-[#E2E8F0] rounded mb-4" />
              <div className="h-7 w-28 bg-[#E2E8F0] rounded" />
            </div>
          ))}
        </div>
        <div className="bg-white border border-[#E2E8F0]">
          <div className="px-6 py-4 border-b border-[#E2E8F0]">
            <div className="h-3 w-40 bg-[#E2E8F0] rounded" />
          </div>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="border-b border-[#E2E8F0] px-6 py-4 flex items-center gap-4">
              <div className="h-3 w-16 bg-[#E2E8F0] rounded" />
              <div className="h-3 w-24 bg-[#E2E8F0] rounded" />
              <div className="h-3 flex-1 bg-[#E2E8F0] rounded" />
              <div className="h-3 w-20 bg-[#E2E8F0] rounded" />
              <div className="h-7 w-24 bg-[#E2E8F0] rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
