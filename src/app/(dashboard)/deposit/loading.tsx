export default function DepositLoading() {
  return (
    <div className="flex flex-1 flex-col overflow-hidden animate-pulse">
      <div className="h-14 border-b border-[#E2E8F0] bg-white" />
      <div className="flex-1 bg-[#F8F9FA] p-4 sm:p-8 flex items-start justify-center">
        <div className="bg-white border border-[#E2E8F0] p-8 w-full max-w-md space-y-6">
          <div className="h-4 w-32 bg-[#E2E8F0] rounded" />
          <div className="h-3 w-64 bg-[#E2E8F0] rounded" />
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 bg-[#E2E8F0] rounded" />
            ))}
          </div>
          <div className="h-12 bg-[#E2E8F0] rounded" />
          <div className="h-10 w-full bg-[#E2E8F0] rounded" />
        </div>
      </div>
    </div>
  );
}
