#include <windows.h>
#include <shellapi.h>
#include <d3d11.h>
#include <tchar.h>
#include <cstring>
#include <cstdint>

#include "imgui.h"
#include "imgui_impl_dx11.h"
#include "imgui_impl_win32.h"

#pragma comment(lib, "d3d11.lib")
#pragma comment(lib, "dxgi.lib")
#pragma comment(lib, "shell32.lib")

static ID3D11Device* g_device = nullptr;
static ID3D11DeviceContext* g_context = nullptr;
static IDXGISwapChain* g_swap_chain = nullptr;
static ID3D11RenderTargetView* g_render_target = nullptr;

static HWND ParseParentWindow() {
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    HWND parent = nullptr;
    if (argv) {
        for (int i = 1; i < argc; ++i) {
            const wchar_t prefix[] = L"--parent-hwnd=";
            if (wcsncmp(argv[i], prefix, wcslen(prefix)) == 0) {
                const auto value = wcstoull(argv[i] + wcslen(prefix), nullptr, 0);
                parent = reinterpret_cast<HWND>(static_cast<uintptr_t>(value));
                break;
            }
        }
        LocalFree(argv);
    }
    return parent;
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
    const HRESULT result = D3D11CreateDeviceAndSwapChain(
        nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, levels, 2,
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

static void DrawOverlayPreview() {
    static int selected_tab = 1;
    static bool enabled = true;
    static bool stream_proof = false;
    static float opacity = 0.72f;
    static float accent[4] = { 0.18f, 0.85f, 0.42f, 1.0f };

    ImGui::SetNextWindowSize(ImVec2(900, 560), ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowPos(ImVec2(80, 60), ImGuiCond_FirstUseEver);
    ImGui::Begin("Td7 - External", nullptr, ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoResize);

    ImGui::PushStyleColor(ImGuiCol_ChildBg, ImVec4(0.035f, 0.043f, 0.050f, 1.0f));
    ImGui::BeginChild("Sidebar", ImVec2(160, 0), true);
    ImGui::TextColored(ImVec4(accent[0], accent[1], accent[2], 1), "TD7");
    ImGui::Separator();
    const char* tabs[] = { "Combat", "Visuals", "Local", "Vehicles", "World", "Settings" };
    for (int i = 0; i < 6; ++i) {
        if (ImGui::Selectable(tabs[i], selected_tab == i, 0, ImVec2(-1, 34))) selected_tab = i;
    }
    ImGui::EndChild();
    ImGui::SameLine();

    ImGui::BeginChild("Content", ImVec2(0, 0), true);
    ImGui::TextColored(ImVec4(accent[0], accent[1], accent[2], 1), "%s", tabs[selected_tab]);
    ImGui::Separator();
    ImGui::BeginChild("Controls", ImVec2(0, 0), false);
    ImGui::Checkbox("Enabled", &enabled);
    ImGui::Checkbox("Stream proof", &stream_proof);
    ImGui::SliderFloat("Opacity", &opacity, 0.10f, 1.0f, "%.2f");
    ImGui::ColorEdit4("Accent", accent, ImGuiColorEditFlags_AlphaBar);
    ImGui::Spacing();
    ImGui::TextDisabled("Native DirectX 11 preview");
    ImGui::TextWrapped("This preview renders only the visual layout. It does not inject into, hook, or access another process.");
    ImGui::EndChild();
    ImGui::EndChild();
    ImGui::End();
}

int APIENTRY WinMain(HINSTANCE instance, HINSTANCE, LPSTR, int) {
    WNDCLASSEXW wc{ sizeof(WNDCLASSEXW), CS_CLASSDC, WndProc, 0, 0, instance, nullptr, nullptr, nullptr, nullptr, L"ImGuiStudioNativePreview", nullptr };
    RegisterClassExW(&wc);
    const HWND parent = ParseParentWindow();
    const DWORD windowStyle = parent ? (WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS | WS_CLIPCHILDREN) : WS_OVERLAPPEDWINDOW;
    HWND hwnd = CreateWindowW(wc.lpszClassName, L"ImGui Studio — Native Preview", windowStyle, parent ? 270 : 100, parent ? 92 : 100, parent ? 900 : 1180, parent ? 700 : 760, parent, nullptr, wc.hInstance, nullptr);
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
