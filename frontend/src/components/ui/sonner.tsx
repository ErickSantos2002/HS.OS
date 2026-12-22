import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="top-right"
      expand
      richColors
      toastOptions={{
        classNames: {
          toast:
            "group toast rounded-xl border shadow-lg group-[.toaster]:w-[380px]",
          title: "font-display text-sm font-semibold text-foreground",
          description: "text-sm leading-snug text-muted-foreground",
          actionButton: "rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-[var(--action-hover)]",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
