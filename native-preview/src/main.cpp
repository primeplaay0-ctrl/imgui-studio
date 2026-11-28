#include <windows.h>
#include <shellapi.h>
#include <d3d11.h>
#include <tchar.h>
#include <cstring>
#include <cstdint>
#include <cstdlib>
#include <fstream>
#include <string>
#include <vector>
#include <unordered_map>
#include <algorithm>

#include "imgui.h"
#include "imgui_impl_dx11.h"
#include "imgui_impl_win32.h"
#include "nlohmann/json.hpp"

#pragma comment(lib, "d3d11.lib")
#pragma comment(lib, "dxgi.lib")
#pragma comment(lib, "shell32.lib")

using json = nlohmann::json;

static ID3D11Device* g_device = nullptr;
static ID3D11DeviceContext* g_context = nullptr;
static IDXGISwapChain* g_swap_chain = nullptr;
static ID3D11RenderTargetView* g_render_target = nullptr;
static std::wstring g_layout_path;
static std::vector<json> g_widgets;
static std::string g_project_name = "ImGui Studio";
static std::unordered_map<std::string, bool> g_checks;
static std::unordered_map<std::string, float> g_sliders;
static std::unordered_map<std::string, std::string> g_inputs;
static ULONGLONG g_layout_write_time = 0;

static std::wstring ParseArgument(const wchar_t* prefix) {
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    std::wstring result;
    if (argv) {
        const size_t prefix_length = wcslen(prefix);
        for (int i = 1; i < argc; ++i) {
            if (wcsncmp(argv[i], prefix, prefix_length) == 0) {
                result = argv[i] + prefix_length;
                break;
            }
        }
        LocalFree(argv);
    }
    return result;
}

static HWND ParseParentWindow() {
    const std::wstring value = ParseArgument(L"--parent-hwnd=");
    if (value.empty()) return nullptr;
    return reinterpret_cast<HWND>(static_cast<uintptr_t>(wcstoull(value.c_str(), nullptr, 0)));
}

static ImVec4 ColorFromJson(const json& widget) {
    const std::string hex = widget.value("color", "#68d979");
    if (hex.size() != 7 || hex[0] != '#') return ImVec4(0.41f, 0.85f, 0.47f, 1.0f);
    const auto channel = [&](size_t offset) { return static_cast<float>(std::strtol(hex.substr(offset, 2).c_str(), nullptr, 16)) / 255.0f; };
    return ImVec4(channel(1), channel(3), channel(5), 1.0f);
}

static void LoadLayout() {
    if (g_layout_path.empty()) return;
    WIN32_FILE_ATTRIBUTE_DATA attributes{};
    if (!GetFileAttributesExW(g_layout_path.c_str(), GetFileExInfoStandard, &attributes)) return;
    const ULARGE_INTEGER stamp{ attributes.ftLastWriteTime.dwLowDateTime, attributes.ftLastWriteTime.dwHighDateTime };
    if (stamp.QuadPart == g_layout_write_time) return;
    std::ifstream file(g_layout_path);
    if (!file) return;
    try {
        json document;
        file >> document;
        if (!document.contains("widgets") || !document["widgets"].is_array()) return;
        g_widgets = document["widgets"].get<std::vector<json>>();
        g_project_name = document.value("project", "ImGui Studio");
        g_layout_write_time = stamp.QuadPart;
    } catch (...) {
        // Keep the last valid layout if a write is still in progress.
    }
}

static void CreateRenderTarget() {
    ID3D11Texture2D* back_buffer = nullptr;
    g_swap_chain->GetBuffer(0, IID_PPV_ARGS(&back_buffer));
    if (back_buffer) {
        g_device->CreateRenderTargetView(back_buffer, nullptr, &g_render_target);
        back_buffer->Release();
    }
}

static void CleanupRenderTarget() {
    if (g_render_target) { g_render_target->Release(); g_render_target = nullptr; }
}

static void CleanupDeviceD3D() {
    CleanupRenderTarget();
    if (g_swap_chain) { g_swap_chain->Release(); g_swap_chain = nullptr; }
    if (g_context) { g_context->Release(); g_context = nullptr; }
    if (g_device) { g_device->Release(); g_device = nullptr; }
}

static bool CreateDeviceD3D(HWND hwnd) {
    DXGI_SWAP_CHAIN_DESC desc{};
    desc.BufferCount = 2;
    desc.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    desc.OutputWindow = hwnd;
    desc.SampleDesc.Count = 1;
    desc.Windowed = TRUE;
    desc.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;

    D3D_FEATURE_LEVEL levels[] = { D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_10_0 };
    D3D_FEATURE_LEVEL level{};
    const HRESULT result = D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, levels, 2,
        D3D11_SDK_VERSION, &desc, &g_swap_chain, &g_device, &level, &g_context);
    if (FAILED(result)) return false;
    CreateRenderTarget();
    return true;
}

extern LRESULT ImGui_ImplWin32_WndProcHandler(HWND, UINT, WPARAM, LPARAM);
static LRESULT WINAPI WndProc(HWND hwnd, UINT msg, WPARAM w_param, LPARAM l_param) {
    if (ImGui_ImplWin32_WndProcHandler(hwnd, msg, w_param, l_param)) return true;
    if (msg == WM_SIZE && g_device && w_param != SIZE_MINIMIZED) {
        CleanupRenderTarget();
        g_swap_chain->ResizeBuffers(0, static_cast<UINT>(LOWORD(l_param)), static_cast<UINT>(HIWORD(l_param)), DXGI_FORMAT_UNKNOWN, 0);
        CreateRenderTarget();
        return 0;
    }
    if (msg == WM_SYSCOMMAND && (w_param & 0xfff0) == SC_KEYMENU) return 0;
    if (msg == WM_DESTROY) { PostQuitMessage(0); return 0; }
    return DefWindowProc(hwnd, msg, w_param, l_param);
}

static ImVec2 SizeOf(const json& widget, ImVec2 fallback) {
    return ImVec2(std::max(20.0f, widget.value("w", fallback.x)), std::max(16.0f, widget.value("h", fallback.y)));
}

static void DrawImportedWidget(const json& widget) {
    if (!widget.value("visible", true)) return;
    const std::string id = widget.value("id", "widget");
    const std::string kind = widget.value("kind", "text");
    const std::string label = widget.value("label", "");
    const std::string source_call = widget.value("sourceCall", "");
    const ImVec2 position(widget.value("x", 0.0f), widget.value("y", 0.0f));
    const ImVec2 size = SizeOf(widget, ImVec2(160.0f, 30.0f));
    const ImVec4 color = ColorFromJson(widget);

    ImGui::SetCursorPos(position);
    ImGui::PushID(id.c_str());
    if (kind == "panel") {
        ImGui::PushStyleColor(ImGuiCol_ChildBg, ImVec4(0.035f, 0.045f, 0.055f, 0.92f));
        ImGui::BeginChild("##panel", size, true, ImGuiWindowFlags_NoScrollbar);
        ImGui::EndChild();
        ImGui::PopStyleColor();
    } else if (kind == "window") {
        ImGui::TextColored(color, "%s", label.c_str());
    } else if (kind == "text") {
        ImGui::TextColored(color, "%s", label.c_str());
    } else if (kind == "checkbox") {
        bool& value = g_checks[id];
        ImGui::Checkbox(label.c_str(), &value);
    } else if (kind == "slider") {
        float& value = g_sliders[id];
        if (g_sliders.find(id) == g_sliders.end()) value = 0.5f;
        ImGui::SliderFloat(label.c_str(), &value, 0.0f, 1.0f, "%.2f");
    } else if (kind == "input") {
        std::string& value = g_inputs[id];
        if (value.empty()) value = label;
        char buffer[256]{};
        strncpy_s(buffer, value.c_str(), sizeof(buffer) - 1);
        if (ImGui::InputText(label.c_str(), buffer, sizeof(buffer))) value = buffer;
    } else if (source_call == "Tab" || source_call == "Selectable") {
        static std::string active_tab;
        const bool active = active_tab == id;
        if (ImGui::Selectable(label.c_str(), active, 0, size)) active_tab = id;
    } else {
        ImGui::Button(label.c_str(), size);
    }
    ImGui::PopID();
}

static void DrawOverlayPreview() {
    LoadLayout();
    json root;
    for (const auto& widget : g_widgets) if (widget.value("kind", "") == "window") { root = widget; break; }
    const std::string title = root.is_object() ? root.value("label", g_project_name) : g_project_name;
    const ImVec2 window_size = root.is_object() ? SizeOf(root, ImVec2(900.0f, 560.0f)) : ImVec2(900.0f, 560.0f);

    ImGui::SetNextWindowSize(window_size, ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowPos(ImVec2(40, 30), ImGuiCond_FirstUseEver);
    ImGui::Begin((title + "###imported-imgui-layout").c_str(), nullptr, ImGuiWindowFlags_NoCollapse);
    if (g_widgets.empty()) {
        ImGui::TextColored(ImVec4(0.41f, 0.85f, 0.47f, 1.0f), "Aguardando layout importado...");
        ImGui::TextWrapped("Importe um ZIP ou uma pasta no editor. O preview nativo renderiza somente componentes detectados com seguranca; ele nao executa o codigo importado.");
    } else {
        for (const auto& widget : g_widgets) DrawImportedWidget(widget);
    }
    ImGui::End();
}

int APIENTRY WinMain(HINSTANCE instance, HINSTANCE, LPSTR, int) {
    g_layout_path = ParseArgument(L"--layout=");
    WNDCLASSEXW wc{ sizeof(WNDCLASSEXW), CS_CLASSDC, WndProc, 0, 0, instance, nullptr, nullptr, nullptr, nullptr, L"ImGuiStudioNativePreview", nullptr };
    RegisterClassExW(&wc);
    const HWND parent = ParseParentWindow();
    const DWORD windowStyle = parent ? (WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS | WS_CLIPCHILDREN) : WS_OVERLAPPEDWINDOW;
    HWND hwnd = CreateWindowW(wc.lpszClassName, L"ImGui Studio — Native Preview", windowStyle, parent ? 270 : 100, parent ? 92 : 100, parent ? 900 : 700, parent ? 700 : 600, parent, nullptr, wc.hInstance, nullptr);
    if (!hwnd) { UnregisterClassW(wc.lpszClassName, wc.hInstance); return 1; }
    if (!CreateDeviceD3D(hwnd)) { CleanupDeviceD3D(); UnregisterClassW(wc.lpszClassName, wc.hInstance); return 1; }
    ShowWindow(hwnd, SW_SHOWDEFAULT);
    UpdateWindow(hwnd);

    IMGUI_CHECKVERSION();
    ImGui::CreateContext();
    ImGuiIO& io = ImGui::GetIO();
    io.ConfigFlags |= ImGuiConfigFlags_NavEnableKeyboard;
    ImGui::StyleColorsDark();
    ImGuiStyle& style = ImGui::GetStyle();
    style.WindowRounding = 8.0f;
    style.ChildRounding = 6.0f;
    style.FrameRounding = 4.0f;
    style.Colors[ImGuiCol_WindowBg] = ImVec4(0.015f, 0.018f, 0.022f, 0.98f);
    style.Colors[ImGuiCol_Border] = ImVec4(0.12f, 0.18f, 0.16f, 1.0f);
    style.Colors[ImGuiCol_Button] = ImVec4(0.05f, 0.10f, 0.08f, 1.0f);
    style.Colors[ImGuiCol_ButtonHovered] = ImVec4(0.08f, 0.25f, 0.15f, 1.0f);
    style.Colors[ImGuiCol_CheckMark] = ImVec4(0.18f, 0.85f, 0.42f, 1.0f);
    style.Colors[ImGuiCol_SliderGrab] = ImVec4(0.18f, 0.85f, 0.42f, 1.0f);
    style.Colors[ImGuiCol_SliderGrabActive] = ImVec4(0.35f, 1.0f, 0.55f, 1.0f);
    ImGui_ImplWin32_Init(hwnd);
    ImGui_ImplDX11_Init(g_device, g_context);

    MSG msg{};
    while (msg.message != WM_QUIT) {
        if (PeekMessage(&msg, nullptr, 0U, 0U, PM_REMOVE)) { TranslateMessage(&msg); DispatchMessage(&msg); continue; }
        ImGui_ImplDX11_NewFrame();
        ImGui_ImplWin32_NewFrame();
        ImGui::NewFrame();
        DrawOverlayPreview();
        ImGui::Render();
        const float clear[4] = { 0.008f, 0.010f, 0.012f, 1.0f };
        g_context->OMSetRenderTargets(1, &g_render_target, nullptr);
        g_context->ClearRenderTargetView(g_render_target, clear);
        ImGui_ImplDX11_RenderDrawData(ImGui::GetDrawData());
        g_swap_chain->Present(1, 0);
    }

    ImGui_ImplDX11_Shutdown();
    ImGui_ImplWin32_Shutdown();
    ImGui::DestroyContext();
    CleanupDeviceD3D();
    DestroyWindow(hwnd);
    UnregisterClassW(wc.lpszClassName, wc.hInstance);
    return 0;
}
