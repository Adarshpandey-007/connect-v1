'use client'

import { useState } from 'react'
import { Mail, ExternalLink, Briefcase, GraduationCap, Trophy, Wrench, FolderGit2, CheckCircle2 } from 'lucide-react'

interface SkillDetail {
  proficiency: number
  category: string
  context: string
  project: string
}

export default function TourCreator() {
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null)

  const skillDetailsMap: Record<string, SkillDetail> = {
    'JavaScript': {
      proficiency: 95,
      category: 'Languages',
      context: 'Applied robust ES6+ JavaScript concepts to structure Supabase Realtime channels, presence states, and uncompressed file upload operations across complex asynchronous browser runtimes.',
      project: 'Connect V4 (This Platform)'
    },
    'TypeScript': {
      proficiency: 95,
      category: 'Languages',
      context: 'Strictly typed all client-server WebSocket endpoints, custom LiveKit state management, and S3 upload proxy configurations inside Connect V4 with 100% build type-safety.',
      project: 'Connect V4 (This Platform)'
    },
    'Next.js': {
      proficiency: 90,
      category: 'Web Development',
      context: 'Leveraged Next.js 16 App Router for robust layouts and created Edge-runtime middlewares for secure session verification and Upstash Redis rate limiters (<2ms response).',
      project: 'Connect V4 (This Platform)'
    },
    'React': {
      proficiency: 92,
      category: 'Web Development',
      context: 'Built highly modular client architectures utilizing React 19 Client components, custom hooks for device diagnostic enumerate APIs, and stateful sandboxes.',
      project: 'Connect V4 (This Platform)'
    },
    'Tailwind CSS': {
      proficiency: 95,
      category: 'Web Development',
      context: 'Styled sleek "Dark IDE" mock interface modules using Tailwind v4 grids, custom HSL glows, and responsive mobile-first layouts.',
      project: 'Connect V4 (This Platform)'
    },
    'Python': {
      proficiency: 88,
      category: 'Languages',
      context: 'Engineered safely formatted LLM pipeline evaluators and data parsers during SWE AI Internship at Ethara AI using program-logical safety gates.',
      project: 'Ethara AI (SWE AI Intern)'
    },
    'Hugging Face': {
      proficiency: 85,
      category: 'ML Tools & AI',
      context: 'Built custom datasets and automated benchmark utilities to evaluate Safety and Reason structures of SFT / DPO generative models during SWE internship.',
      project: 'Ethara AI (SWE AI Intern)'
    },
    'MongoDB': {
      proficiency: 85,
      category: 'Web Development',
      context: 'Constructed responsive user attendance tables and custom schema grids inside Pragati, ensuring smooth document transactions.',
      project: 'Pragati'
    },
    'OpenCV': {
      proficiency: 80,
      category: 'ML Tools & AI',
      context: 'Engineered real-time agricultural pest analyzer routines inside KrishiSetu and implemented webcam face/motion scanning checks for rural education SIH mentoring programs.',
      project: 'KrishiSetu / SIH 2025'
    },
    'Git': {
      proficiency: 90,
      category: 'DevOps & Cloud',
      context: 'Managed semantic branching strategies and secure Git commits for team deployments on Render, Vercel, and GitHub pages.',
      project: 'Connect V4 (This Platform)'
    },
    'Basic AWS': {
      proficiency: 78,
      category: 'DevOps & Cloud',
      context: 'Configured secure IAM buckets and S3 server-side cryptographic decryption triggers inside Connect V4 storage vaults.',
      project: 'Connect V4 (This Platform)'
    }
  }
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
      
      {/* Profile Header & Contact Card */}
      <div className="rounded-xl border border-gray-800 bg-[#0d1117] p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full blur-2xl pointer-events-none" />
        
        <div className="flex flex-col md:flex-row items-center md:items-start justify-between space-y-4 md:space-y-0">
          <div className="flex flex-col md:flex-row items-center space-y-3 md:space-y-0 md:space-x-4 text-center md:text-left">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/5 text-2xl font-mono font-bold text-blue-400">
              AP
            </div>
            <div>
              <h3 className="text-xl font-bold text-white tracking-tight">Adarsh Pandey</h3>
              <p className="text-sm text-blue-400 font-mono">Full-Stack & Systems Engineer | SWE AI Intern @ Ethara AI</p>
              <p className="text-xs text-gray-400 mt-1">Vishveshwarya Group of Institutions, Greater Noida, UP</p>
            </div>
          </div>

          <div className="flex flex-col space-y-1.5 text-xs text-gray-400 font-mono text-center md:text-right w-full md:w-auto">
            <div className="flex items-center justify-center md:justify-end space-x-2">
              <Mail size={12} className="text-blue-400" />
              <a href="mailto:adarshpandey6364@gmail.com" className="hover:text-blue-300 transition-colors">adarshpandey6364@gmail.com</a>
            </div>
            <div className="flex items-center justify-center md:justify-end space-x-3 mt-1 pt-1.5 border-t border-gray-800/40">
              <a href="https://github.com/Adarshpandey-007" target="_blank" rel="noopener noreferrer" className="flex items-center space-x-1 hover:text-white transition-colors">
                <svg className="h-3 w-3 fill-current text-blue-400" viewBox="0 0 24 24"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg>
                <span>GitHub</span>
              </a>
              <span className="text-gray-700">|</span>
              <a href="https://www.linkedin.com/in/adarsh-pandey07/" target="_blank" rel="noopener noreferrer" className="flex items-center space-x-1 hover:text-white transition-colors">
                <span className="text-blue-400 font-bold font-mono">in</span>
                <span>LinkedIn</span>
              </a>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-gray-800/60">
          <p className="text-sm text-gray-300 leading-relaxed">
            Innovative developer with hands-on experience in designing intelligent systems, building scalable software solutions, and integrating AI-driven technologies across multiple domains, with a strong record of delivering impactful projects through hackathons and real-world applications.
          </p>
        </div>
      </div>

      {/* Main Core Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* LEFT BLOCK: Experience & Education (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          
          {/* SWE Intern @ Ethara AI */}
          <div className="rounded-xl border border-gray-800 bg-[#0d1117]/60 p-5">
            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center mb-4">
              <Briefcase size={14} className="text-blue-400 mr-2" /> Professional Experience
            </h4>
            
            <div className="space-y-4">
              <div className="border-l-2 border-blue-500/40 pl-4 relative">
                <div className="absolute h-2.5 w-2.5 rounded-full bg-blue-400 -left-[6px] top-1.5" />
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center">
                  <span className="text-sm font-bold text-white">SWE AI Intern</span>
                  <span className="text-xs font-mono text-gray-500">Feb 2026 – Present</span>
                </div>
                <p className="text-xs text-blue-400 font-mono mt-0.5">Ethara AI (Green Rider Technology LLP)</p>
                
                <ul className="mt-3 space-y-2 text-xs text-gray-400 list-disc pl-4 leading-relaxed">
                  <li><span className="text-gray-300 font-semibold">Backend & Pipeline Engineering:</span> Developed and maintained Python-based data pipelines using Hugging Face libraries, structuring complex workflows to optimize LLMs for instruction-following and safety.</li>
                  <li><span className="text-gray-300 font-semibold">Automated Testing Suites:</span> Engineered robust Python evaluation frameworks utilizing programmatic logic to systematically test, benchmark, and report on system accuracy and reasoning capabilities.</li>
                  <li><span className="text-gray-300 font-semibold">Systems Optimization:</span> Contributed to complex optimization workflows (SFT, DPO) for generative AI systems, ensuring reliable, structured, and high-quality data outputs for downstream applications.</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Education & Activities */}
          <div className="rounded-xl border border-gray-800 bg-[#0d1117]/60 p-5">
            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center mb-4">
              <GraduationCap size={14} className="text-blue-400 mr-2" /> Education & Background
            </h4>

            <div className="border-l-2 border-purple-500/40 pl-4 relative">
              <div className="absolute h-2.5 w-2.5 rounded-full bg-purple-400 -left-[6px] top-1.5" />
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center">
                <span className="text-sm font-bold text-white">B.Tech in Computer Science & Engineering</span>
                <span className="text-xs font-mono text-gray-500">Graduating 2027</span>
              </div>
              <p className="text-xs text-purple-400 font-mono mt-0.5">Vishveshwarya Group of Institutions, Greater Noida, UP</p>
              <div className="mt-1.5 flex items-center space-x-2">
                <span className="text-[10px] bg-purple-500/10 text-purple-400 px-2 py-0.5 rounded border border-purple-500/20 font-mono">CGPA: 8.2</span>
              </div>
            </div>

            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center mt-6 mb-4">
              <Trophy size={14} className="text-amber-400 mr-2" /> Community Leadership & Awards
            </h4>

            <ul className="space-y-2.5 text-xs text-gray-400 pl-1">
              <li className="flex items-start">
                <CheckCircle2 className="text-amber-400 mr-2 shrink-0 mt-0.5" />
                <div>
                  <span className="text-white font-semibold">Vice President @ CodeX:</span>
                  <span className="ml-1">Leading a technical community of 300+ students, managing developer bootcamps and algorithmic contests.</span>
                </div>
              </li>
              <li className="flex items-start">
                <CheckCircle2 className="text-amber-400 mr-2 shrink-0 mt-0.5" />
                <div>
                  <span className="text-white font-semibold">Mentor, SIH 2025 Grand Finale:</span>
                  <span className="ml-1">Guided an engineering squad in building an Automated RFID/Camera Attendance System for rural educational institutes.</span>
                </div>
              </li>
              <li className="flex items-start">
                <CheckCircle2 className="text-amber-400 mr-2 shrink-0 mt-0.5" />
                <div>
                  <span className="text-white font-semibold">1st Place Hackathon Winner:</span>
                  <span className="ml-1">Won 1st place among 250+ teams at the university hackathon (HealthEd Pro) and CodeChef Hackathon, Vishveshwarya.</span>
                </div>
              </li>
              <li className="flex items-start">
                <CheckCircle2 className="text-amber-400 mr-2 shrink-0 mt-0.5" />
                <div>
                  <span className="text-white font-semibold">Parliamentary Debate Winner:</span>
                  <span className="ml-1">Won 1st and 2nd places in regional Parliamentary Debates on reservation and industrialization parameters (2025).</span>
                </div>
              </li>
            </ul>
          </div>

        </div>

        {/* RIGHT BLOCK: Skills & Projects Showcase (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          
          {/* Skills Grid */}
          <div className="rounded-xl border border-gray-800 bg-[#0d1117]/60 p-5">
            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center mb-4">
              <Wrench size={14} className="text-blue-400 mr-2" /> Technical Skills Matrix
            </h4>
            
            <div className="space-y-3.5 text-xs">
              <div className="text-[9px] text-gray-500 font-mono uppercase tracking-widest text-right select-none animate-pulse">
                💡 Click tags to inspect experience logs
              </div>

              <div>
                <span className="text-gray-400 font-mono block mb-1">Languages:</span>
                <div className="flex flex-wrap gap-1.5">
                  {['JavaScript', 'TypeScript', 'Python', 'C', 'Basic PHP'].map((s) => {
                    const hasDetail = s in skillDetailsMap
                    return hasDetail ? (
                      <button
                        key={s}
                        onClick={() => setSelectedSkill(s)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer hover:scale-105 active:scale-95 transition-all ${
                          selectedSkill === s 
                            ? 'bg-blue-600 text-white border-blue-400 shadow-md font-semibold' 
                            : 'bg-blue-500/10 text-blue-300 border-blue-500/20 hover:border-blue-400/40'
                        }`}
                      >
                        {s} •
                      </button>
                    ) : (
                      <span key={s} className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 font-mono text-[10px] border border-blue-500/10">{s}</span>
                    )
                  })}
                </div>
              </div>
              
              <div>
                <span className="text-gray-400 font-mono block mb-1">Web Development:</span>
                <div className="flex flex-wrap gap-1.5">
                  {['React', 'Next.js', 'Node.js', 'Express.js', 'Tailwind CSS', 'MongoDB', 'MySQL', 'Firebase'].map((s) => {
                    const hasDetail = s in skillDetailsMap
                    return hasDetail ? (
                      <button
                        key={s}
                        onClick={() => setSelectedSkill(s)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer hover:scale-105 active:scale-95 transition-all ${
                          selectedSkill === s 
                            ? 'bg-purple-600 text-white border-purple-400 shadow-md font-semibold' 
                            : 'bg-purple-500/10 text-purple-300 border-purple-500/20 hover:border-purple-400/40'
                        }`}
                      >
                        {s} •
                      </button>
                    ) : (
                      <span key={s} className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 font-mono text-[10px] border border-purple-500/10">{s}</span>
                    )
                  })}
                </div>
              </div>

              <div>
                <span className="text-gray-400 font-mono block mb-1">ML Tools & AI:</span>
                <div className="flex flex-wrap gap-1.5">
                  {['OpenCV', 'PyTorch', 'Hugging Face', 'Gemini TTS/STT', 'Prompt Engineering', 'N8N AI Agent'].map((s) => {
                    const hasDetail = s in skillDetailsMap
                    return hasDetail ? (
                      <button
                        key={s}
                        onClick={() => setSelectedSkill(s)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer hover:scale-105 active:scale-95 transition-all ${
                          selectedSkill === s 
                            ? 'bg-emerald-600 text-white border-emerald-400 shadow-md font-semibold' 
                            : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20 hover:border-emerald-400/40'
                        }`}
                      >
                        {s} •
                      </button>
                    ) : (
                      <span key={s} className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 font-mono text-[10px] border border-emerald-500/10">{s}</span>
                    )
                  })}
                </div>
              </div>

              <div>
                <span className="text-gray-400 font-mono block mb-1">DevOps & Cloud:</span>
                <div className="flex flex-wrap gap-1.5">
                  {['Basic AWS', 'GCP (Firestore)', 'CI/CD pipelines', 'Git', 'Vercel', 'Render', 'Figma'].map((s) => {
                    const hasDetail = s in skillDetailsMap
                    return hasDetail ? (
                      <button
                        key={s}
                        onClick={() => setSelectedSkill(s)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer hover:scale-105 active:scale-95 transition-all ${
                          selectedSkill === s 
                            ? 'bg-amber-600 text-white border-amber-400 shadow-md font-semibold' 
                            : 'bg-amber-500/10 text-amber-300 border-amber-500/20 hover:border-amber-400/40'
                        }`}
                      >
                        {s} •
                      </button>
                    ) : (
                      <span key={s} className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-mono text-[10px] border border-amber-500/10">{s}</span>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Interactive Experience Details block */}
            {selectedSkill && skillDetailsMap[selectedSkill] && (
              <div className="mt-4 p-4 rounded-xl border border-blue-500/20 bg-blue-500/[0.02] animate-in slide-in-from-top-2 duration-200 space-y-2 select-none">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center">
                    <span className="h-2 w-2 rounded-full bg-blue-400 mr-2 animate-ping shrink-0" />
                    {selectedSkill} — {skillDetailsMap[selectedSkill].category}
                  </span>
                  <button 
                    onClick={() => setSelectedSkill(null)}
                    className="text-[10px] text-gray-500 hover:text-gray-300 font-mono cursor-pointer"
                  >
                    [Close]
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center space-x-2 text-[10px] font-mono">
                    <span className="text-gray-400 shrink-0 font-bold">PROFICIENCY:</span>
                    <div className="h-1.5 w-full bg-gray-800 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-500 rounded-full transition-all duration-300" style={{ width: `${skillDetailsMap[selectedSkill].proficiency}%` }} />
                    </div>
                    <span className="text-blue-300 font-bold shrink-0">{skillDetailsMap[selectedSkill].proficiency}%</span>
                  </div>
                  <p className="text-[11px] text-gray-300 leading-normal font-sans pt-1">
                    {skillDetailsMap[selectedSkill].context}
                  </p>
                  <div className="text-[9px] font-mono text-gray-500 uppercase tracking-wider pt-1.5 border-t border-gray-800/40">
                    Project Reference: <span className="text-blue-400 font-bold">{skillDetailsMap[selectedSkill].project}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Signature Projects */}
          <div className="rounded-xl border border-gray-800 bg-[#0d1117]/60 p-5">
            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center mb-4">
              <FolderGit2 size={14} className="text-blue-400 mr-2" /> Signature Projects
            </h4>

            <div className="space-y-4">
              
              {/* Project 1: Connect V4 */}
              <div className="group border-b border-gray-800/60 pb-3 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white group-hover:text-blue-400 transition-colors">Connect V4 (This Platform)</span>
                  <span className="text-[9px] font-mono bg-blue-500/10 text-blue-400 px-1.5 py-0.5 rounded">Current Release</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1 leading-normal">Secure communications with LiveKit Edge SFU calling, custom BYOS S3 buckets, and service worker offline caching.</p>
              </div>

              {/* Project 2: Pragati */}
              <div className="group border-b border-gray-800/60 pb-3 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white group-hover:text-purple-400 transition-colors">Pragati</span>
                  <span className="text-[9px] font-mono bg-purple-500/10 text-purple-400 px-1.5 py-0.5 rounded">2026</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1 leading-normal">Role-based school management platform. Integrated secure JWT controls, responsive attendance tables, and robust JSON data persistence.</p>
              </div>

              {/* Project 3: KrishiSetu */}
              <div className="group border-b border-gray-800/60 pb-3 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white group-hover:text-emerald-400 transition-colors">KrishiSetu</span>
                  <span className="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded">2025</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1 leading-normal">Voice-first React Native agricultural advisor. Built multilingual TTS/STT WAV Normalization, OpenCV pest analyzer, and real-time Mandi price tracker.</p>
              </div>

              {/* Project 4: HealthEd Pro */}
              <div className="group border-b border-gray-800/60 pb-3 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white group-hover:text-amber-400 transition-colors">HealthEd Pro</span>
                  <span className="text-[9px] font-mono bg-amber-500/10 text-amber-400 px-1.5 py-0.5 rounded">1st Place Hack</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-1 leading-normal">AI-powered mental health dashboard with GAD-7/PHQ-9 question branching, severity scorers, and empathetic Gemini integrations.</p>
              </div>

            </div>
          </div>

        </div>

      </div>

    </div>
  )
}
