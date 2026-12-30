Pod::Spec.new do |s|
  s.name           = 'OnPhoneSpeech'
  s.version        = '1.0.0'
  s.summary        = 'Turns English speech into text on the phone'
  s.license        = { type: 'Apache-2.0', file: 'licenses/TinyASR.txt' }
  s.author         = 'Indiego Lab'
  s.homepage       = 'https://github.com/buildwithfur/bluetape'
  s.platforms      = { ios: '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/buildwithfur/bluetape.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = 'ios/*.swift'
  s.vendored_frameworks = 'ios/TinyASR.xcframework'
  s.resource_bundles = { 'OnPhoneSpeech' => ['model/*', 'licenses/*'] }
  # The library is built for Apple silicon only.
  no_intel = { 'EXCLUDED_ARCHS[sdk=iphonesimulator*]' => 'x86_64' }
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', **no_intel }
  s.user_target_xcconfig = no_intel
end
