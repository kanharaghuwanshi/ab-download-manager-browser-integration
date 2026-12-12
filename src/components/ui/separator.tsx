import * as React from "react"
import * as SeparatorPrimitive from "@radix-ui/react-separator"
import {cn} from "~/lib/utils"

export function Separator({className, ...props}: React.ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>) {
    return <SeparatorPrimitive.Root decorative className={cn("h-px w-full shrink-0 bg-border", className)} {...props}/>
}
