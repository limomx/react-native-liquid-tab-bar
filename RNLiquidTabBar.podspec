require 'json'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'RNLiquidTabBar'
  s.version = package['version']
  s.summary = package['description']
  s.license = { :type => 'MIT', :file => 'LICENSE' }
  s.author = package['author']
  s.homepage = "https://www.npmjs.com/package/#{package['name']}"
  s.source = { :http => "https://registry.npmjs.org/#{package['name']}/-/#{File.basename(package['name'])}-#{s.version}.tgz" }
  s.platform = :ios, '15.1'
  s.source_files = 'ios/*.{mm,h}'
  s.private_header_files = 'ios/*.h'
  s.pod_target_xcconfig = { 'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20' }
  s.dependency 'React-Core'
end
