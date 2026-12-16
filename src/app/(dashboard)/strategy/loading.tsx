export default function StrategyLoading() {
  return (
    <div className="flex flex-1 flex-col overflow-hidden animate-pulse">
      <div className="h-14 border-b border-[#E2E8F0] bg-white" />
      <div className="flex-1 bg-[#F8F9FA] p-4 sm:p-8 space-y-6">
        <div className="bg-white border border-[#E2E8F0] px-6 py-5">
          <div className="h-3 w-40 bg-[#E2E8F0] rounded mb-2" />
          <div className="h-2.5 w-64 bg-[#E2E8F0] rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="bg-white border border-[#E2E8F0] p-6 space-y-4">
              <div className="h-3 w-24 bg-[#E2E8F0] rounded" />
              <div className="h-5 w-40 bg-[#E2E8F0] rounded" />
              <div className="space-y-2">
                <div className="h-2.5 w-full bg-[#E2E8F0] rounded" />
                <div className="h-2.5 w-5/6 bg-[#E2E8F0] rounded" />
              </div>
              <div className="h-9 w-full bg-[#E2E8F0] rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
