import { File, FileSpreadsheet, FileText, Image as ImageIcon } from 'lucide-react';
import { cn, getFileCategory } from '@/lib/utils';

interface FileTypeIconProps {
  fileType?: string | null;
  fileName: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function FileTypeIcon({ fileType, fileName, size = 'md', className }: FileTypeIconProps) {
  const category = getFileCategory(fileType, fileName);

  const boxSizes = {
    sm: 'h-8 w-8 rounded-lg',
    md: 'h-10 w-10 rounded-lg',
    lg: 'h-14 w-14 rounded-xl',
  };
  const iconSizes = {
    sm: 'h-4 w-4',
    md: 'h-5 w-5',
    lg: 'h-7 w-7',
  };

  const tintClasses: Record<typeof category, string> = {
    pdf: 'bg-[#EDEBF5] text-[#5D5394] border border-[#DCD6EC]',
    word: 'bg-[#F0EEF8] text-[#4B427B] border border-[#DFDAEE]',
    excel: 'bg-[#E9E6F4] text-[#5D5394] border border-[#D8D2EA]',
    image: 'bg-[#F3F1FA] text-[#6B5FA8] border border-[#E2DDF0]',
    other: 'bg-[#F1F1F3] text-[#5D5394] border border-[#E2E1E8]',
  };

  const Icon =
    category === 'excel'
      ? FileSpreadsheet
      : category === 'image'
        ? ImageIcon
        : category === 'pdf' || category === 'word'
          ? FileText
          : File;

  const label =
    category === 'pdf'
      ? 'PDF'
      : category === 'word'
        ? 'DOC'
        : category === 'excel'
          ? 'XLS'
          : category === 'image'
            ? 'IMG'
            : 'FILE';

  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-center shrink-0',
        boxSizes[size],
        tintClasses[category],
        className,
      )}
      title={label}
    >
      <Icon className={iconSizes[size]} />
    </div>
  );
}
