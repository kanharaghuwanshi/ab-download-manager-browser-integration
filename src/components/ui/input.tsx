import * as React from "react"
import {cn} from "~/lib/utils"

export const inputStyles =
    "w-full rounded-md border border-input bg-secondary/40 px-2.5 text-sm transition-colors duration-150 " +
    "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-1 " +
    "focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"

export const Input = React.forwardRef<HTMLInputElement, React.ComponentPropsWithoutRef<"input">>(
    ({className, type, ...props}, ref) =>
        <input type={type} className={cn("h-8", inputStyles, className)} ref={ref} {...props}/>,
)
Input.displayName = "Input"
