"""Ephemeral loopback-only WebKitGTK 4.1 browser for the media acceptance fixture."""
import ctypes as ffi
import os
import sys
from urllib.parse import urlsplit


def bind(lib, name, result, *arguments):
    fn = getattr(lib, name)
    fn.restype = result
    fn.argtypes = arguments
    return fn


def main(url):
    parsed = urlsplit(url)
    if parsed.scheme != "http" or parsed.hostname != "127.0.0.1" or parsed.path != "/__acceptance":
        sys.exit("Expected the local acceptance fixture.")
    os.environ.setdefault("GST_AUDIO_SINK", "fakesink")
    os.environ.setdefault("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
    gtk = ffi.CDLL("libgtk-3.so.0")
    webkit = ffi.CDLL("libwebkit2gtk-4.1.so.0")
    gobject = ffi.CDLL("libgobject-2.0.so.0")
    pointer, integer, string, size = ffi.c_void_p, ffi.c_int, ffi.c_char_p, ffi.c_size_t
    bind(gtk, "gtk_init", None, pointer, pointer)(None, None)
    context = bind(webkit, "webkit_web_context_new_ephemeral", pointer)()
    # Scripted clicks have no hardware gesture. Allow autoplay in this private view only.
    enum = bind(webkit, "webkit_autoplay_policy_get_type", size)()
    enum_class = bind(gobject, "g_type_class_ref", pointer, size)(enum)
    allow = bind(gobject, "g_enum_get_value_by_nick", pointer, pointer, string)(enum_class, b"allow")
    policy_constructor = webkit.webkit_website_policies_new_with_policies
    policy_constructor.restype = pointer
    policy = policy_constructor(string(b"autoplay"), ffi.cast(allow, ffi.POINTER(integer))[0], pointer())
    view_type = bind(webkit, "webkit_web_view_get_type", size)()
    gobject.g_object_new.restype = pointer
    view = gobject.g_object_new(size(view_type), string(b"web-context"), pointer(context),
                                string(b"website-policies"), pointer(policy), pointer())
    settings = bind(webkit, "webkit_web_view_get_settings", pointer, pointer)(view)
    for name in ("enable_media_stream", "enable_mock_capture_devices"):
        bind(webkit, "webkit_settings_set_" + name, None, pointer, integer)(settings, 1)
    bind(webkit, "webkit_settings_set_media_playback_requires_user_gesture", None, pointer, integer)(settings, 0)
    request_type = bind(webkit, "webkit_user_media_permission_request_get_type", size)()
    is_kind = bind(gobject, "g_type_check_instance_is_a", integer, pointer, size)
    allow_capture = bind(webkit, "webkit_permission_request_allow", None, pointer)
    uri = bind(webkit, "webkit_web_view_get_uri", string, pointer)
    callback = ffi.CFUNCTYPE(integer, pointer, pointer, pointer)

    @callback
    def permission(source, request, unused):
        if uri(source) == url.encode() and is_kind(request, request_type):
            allow_capture(request)
            return 1
        return 0

    bind(gobject, "g_signal_connect_data", size, pointer, string, callback, pointer, pointer, integer)(
        view, b"permission-request", permission, None, None, 0)
    window = bind(gtk, "gtk_window_new", pointer, integer)(0)
    bind(gtk, "gtk_container_add", None, pointer, pointer)(window, view)
    bind(gtk, "gtk_widget_show_all", None, pointer)(window)
    bind(webkit, "webkit_web_view_load_uri", None, pointer, string)(view, url.encode())
    bind(gtk, "gtk_main", None)()


if __name__ == "__main__":
    main(sys.argv[1])
