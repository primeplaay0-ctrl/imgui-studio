cmake_minimum_required(VERSION 3.24)
project(ImGuiStudioNativePreview LANGUAGES CXX)

include(FetchContent)

FetchContent_Declare(
  imgui
  GIT_REPOSITORY https://github.com/ocornut/imgui.git
  GIT_TAG v1.91.9b
  GIT_SHALLOW TRUE
)
FetchContent_Populate(imgui)

FetchContent_Declare(
  json
  GIT_REPOSITORY https://github.com/nlohmann/json.git
  GIT_TAG v3.11.3
  GIT_SHALLOW TRUE
)
FetchContent_Populate(json)

set(IMGUI_DIR ${imgui_SOURCE_DIR})
add_executable(imgui-studio-preview WIN32
  src/main.cpp
  ${IMGUI_DIR}/imgui.cpp
  ${IMGUI_DIR}/imgui_draw.cpp
  ${IMGUI_DIR}/imgui_tables.cpp
  ${IMGUI_DIR}/imgui_widgets.cpp
  ${IMGUI_DIR}/backends/imgui_impl_dx11.cpp
  ${IMGUI_DIR}/backends/imgui_impl_win32.cpp
)

target_compile_features(imgui-studio-preview PRIVATE cxx_std_17)
target_include_directories(imgui-studio-preview PRIVATE ${IMGUI_DIR} ${IMGUI_DIR}/backends ${json_SOURCE_DIR}/single_include)
target_link_libraries(imgui-studio-preview PRIVATE d3d11 dxgi)
target_compile_definitions(imgui-studio-preview PRIVATE UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN)

if(MSVC)
  target_compile_options(imgui-studio-preview PRIVATE /W4 /permissive-)
endif()
