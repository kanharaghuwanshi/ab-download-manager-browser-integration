import React from "react";
// MyIDM logo (same drawing as the app's assets/myidm/myidm-mark.svg)
export function AppIcon(
    props: {
        className: string,
    }
) {
    return <div {...props} >
        <svg width="100%" height="100%" viewBox="88 100 336 336" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="myidm_mark" x1="118" y1="104" x2="394" y2="432" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#10B981"/>
                    <stop offset="1" stopColor="#0EA5E9"/>
                </linearGradient>
            </defs>
            <g fill="url(#myidm_mark)">
                <rect x="162" y="150" width="44" height="112" rx="22"/>
                <rect x="234" y="104" width="44" height="158" rx="22"/>
                <rect x="306" y="174" width="44" height="88" rx="22"/>
                <path d="M132 236 H380 L256 352 Z" stroke="url(#myidm_mark)" strokeWidth="24" strokeLinejoin="round"/>
            </g>
            <path d="M118 318 V372 Q118 412 158 412 H354 Q394 412 394 372 V318" stroke="url(#myidm_mark)"
                  strokeWidth="40" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
    </div>
}

