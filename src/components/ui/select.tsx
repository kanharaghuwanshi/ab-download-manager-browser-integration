import * as React from "react"
import * as SelectPrimitive from "@radix-ui/react-select"
import {Check, ChevronDown} from "lucide-react"
import {cn} from "~/lib/utils"

export const Select = SelectPrimitive.Root
export const SelectValue = SelectPrimitive.Value

export function SelectTrigger({className, children, ...props}: React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>) {
    return <SelectPrimitive.Trigger
        className={cn(
            "flex h-8 w-full items-center justify-between rounded-md border border-input bg-secondary/40 px-2.5 text-sm transition-colors duration-150",
            "hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
            className,
        )}
        {...props}
    >
        {children}
        <SelectPrimitive.Icon asChild><ChevronDown className="h-4 w-4 opacity-50"/></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
}

export function SelectContent({className, children, ...props}: React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>) {
    return <SelectPrimitive.Portal>
        <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            className={cn(
                "relative z-50 max-h-80 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md",
                "duration-150 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
                className,
            )}
            {...props}
        >
            <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
}

export function SelectItem({className, children, ...props}: React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
    return <SelectPrimitive.Item
        className={cn(
            "relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pe-8 ps-2 text-sm outline-none focus:bg-accent focus:text-accent-foreground",
            className,
        )}
        {...props}
    >
        <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
        <span className="absolute end-2 flex h-3.5 w-3.5 items-center justify-center">
            <SelectPrimitive.ItemIndicator><Check className="h-4 w-4"/></SelectPrimitive.ItemIndicator>
        </span>
    </SelectPrimitive.Item>
}
