import {spawnSync} from 'node:child_process'
import {join} from 'node:path'

// Keep credential material off the command line and out of PowerShell history.
function transform(mode,input){
 const script=`
 $ErrorActionPreference='Stop'
 Add-Type -AssemblyName System.Security
 $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
 $context=[Text.Encoding]::UTF8.GetBytes('xmyctk/geelark/v1')
 $result=[System.Security.Cryptography.ProtectedData]::${mode}($bytes,$context,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
 [Console]::Write([Convert]::ToBase64String($result))
 `
 const exe=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
 const result=spawnSync(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{
   windowsHide:true,timeout:10000,encoding:'utf8',input:input.toString('base64')
 })
 if(result.status!==0||!result.stdout?.trim())throw Error('Windows 加密服务不可用，请检查当前 Windows 用户。')
 return Buffer.from(result.stdout.trim(),'base64')
}
export const protect=token=>transform('Protect',Buffer.from(token))
export const unprotect=value=>transform('Unprotect',Buffer.from(value)).toString()
