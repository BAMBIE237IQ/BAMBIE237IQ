// ==================== ICONS (Phosphor duotone) ====================
// Le code historique écrit des icônes Material : <span class="material-icons-outlined">home</span>.
// Plutôt que de réécrire chaque gabarit, on convertit à la volée vers Phosphor bicolore,
// y compris les icônes ajoutées ou modifiées plus tard (MutationObserver).
const MI_TO_PH = {
    movie_filter: 'film-slate', design_services: 'bounding-box', architecture: 'blueprint', image: 'image', library_music: 'music-notes', mic: 'microphone', upload: 'upload-simple', brush: 'paint-brush', play_arrow: 'play', pause: 'pause', stop: 'stop', stop_circle: 'stop-circle', info: 'info', replay: 'rewind', forward: 'fast-forward', collections: 'images', music_note: 'music-note', subtitles: 'subtitles', sentiment_satisfied: 'smiley', add_photo_alternate: 'image-square', format_paint: 'paint-roller', record_voice_over: 'user-sound', hourglass_top: 'hourglass-high',
    home: 'house', view_week: 'list-checks', calendar_month: 'calendar-check', donut_large: 'chart-pie-slice',
    subscriptions: 'repeat', account_balance_wallet: 'wallet', query_stats: 'chart-line-up',
    format_list_bulleted: 'notebook', fitness_center: 'heartbeat', task_alt: 'check-circle', menu: 'dots-three-outline',
    chevron_right: 'caret-right', chevron_left: 'caret-left', expand_more: 'caret-down',
    add: 'plus', add_circle: 'plus-circle', add_circle_outline: 'plus-circle', add_card: 'credit-card',
    edit: 'pencil-simple', edit_note: 'note-pencil', close: 'x', delete: 'trash', delete_forever: 'trash-simple', check: 'check',
    check_circle: 'check-circle', radio_button_unchecked: 'circle', done_all: 'checks', cancel: 'x-circle',
    trending_up: 'trend-up', trending_down: 'trend-down', arrow_upward: 'arrow-up', arrow_downward: 'arrow-down', remove: 'minus',
    today: 'calendar-dot', calendar_today: 'calendar-blank', history: 'clock-counter-clockwise',
    wb_sunny: 'sun', nights_stay: 'moon-stars', emoji_events: 'trophy', local_fire_department: 'fire',
    area_chart: 'chart-line', show_chart: 'chart-line-up', bar_chart: 'chart-bar', pie_chart: 'chart-pie-slice',
    analytics: 'chart-bar-horizontal', speed: 'gauge', compare_arrows: 'arrows-left-right',
    visibility: 'eye', visibility_off: 'eye-slash', save_alt: 'download-simple', save: 'floppy-disk',
    download: 'file-csv', refresh: 'arrow-clockwise', receipt_long: 'receipt', restaurant: 'fork-knife',
    psychology: 'brain', monitor_weight: 'scales', accessibility_new: 'person-simple', backspace: 'backspace',
    account_balance: 'bank', money_off: 'money', favorite: 'heart', notifications: 'bell', drag_indicator: 'dots-six-vertical', settings: 'gear-six', content_copy: 'copy', login: 'sign-in',
    pause_circle: 'pause-circle', play_circle: 'play-circle',
    movie: 'video-camera', folder: 'folder-simple',
    chat: 'chat-circle-text', help: 'question', calculate: 'calculator', payments: 'money', groups: 'users-three', percent: 'percent', autorenew: 'arrows-clockwise', person_off: 'user-minus', event_seat: 'armchair', drag_handle: 'equals',
    auto_fix_high: 'magic-wand', arrow_back: 'arrow-left', person: 'user', sticky_note_2: 'note', keep: 'push-pin', keep_off: 'push-pin-slash', search: 'magnifying-glass',
    translate: 'translate', open_in_new: 'arrow-square-out', password: 'password', key: 'key', visibility: 'eye', visibility_off: 'eye-slash',
    video_library: 'film-strip', star: 'star', content_paste: 'clipboard-text', link: 'link', share: 'share-network', arrow_forward: 'arrow-right', smartphone: 'device-mobile',
    tiktok: 'tiktok-logo', instagram: 'instagram-logo', youtube: 'youtube-logo', facebook: 'facebook-logo', x_logo: 'x-logo', pinterest: 'pinterest-logo',
    vimeo: 'vimeo-logo', threads: 'threads-logo', snapchat: 'snapchat-logo', linkedin: 'linkedin-logo', public: 'globe',
    auto_awesome: 'sparkle', send: 'paper-plane-tilt', grid_view: 'squares-four', hub: 'graph', fit_screen: 'corners-out', hourglass_empty: 'hourglass', open_in_full: 'arrows-out-simple',
    bolt: 'lightning', expand_less: 'caret-up', checklist: 'list-checks', upload_file: 'file-arrow-up', photo_camera: 'camera', picture_as_pdf: 'file-pdf', event: 'calendar-blank', undo: 'arrow-counter-clockwise',
    crop_free: 'selection', table_view: 'table', lightbulb: 'lightbulb', repeat: 'repeat', add_task: 'list-plus',
    smart_toy: 'robot', tune: 'sliders-horizontal', folder_open: 'folder-open', sync: 'arrows-clockwise', bug_report: 'bug', terminal: 'terminal-window', keyboard_arrow_up: 'caret-up', keyboard_arrow_down: 'caret-down', description: 'file-text', wifi_off: 'wifi-slash', computer: 'desktop'
};

function convertIcon(el) {
    const name = el.textContent.trim();
    if (!name) return;
    const ph = MI_TO_PH[name] || 'circle';
    el.classList.forEach(c => { if (c.startsWith('ph-')) el.classList.remove(c); });
    el.classList.add('ph-duotone', 'ph-' + ph);
    el.dataset.mi = name;
    el.setAttribute('aria-hidden', 'true');
    el.textContent = '';
}

function convertIconsIn(root) {
    if (root.nodeType !== 1) return;
    if (root.classList.contains('material-icons-outlined')) convertIcon(root);
    root.querySelectorAll('.material-icons-outlined').forEach(el => { if (el.textContent.trim()) convertIcon(el); });
}

(function initIcons() {
    convertIconsIn(document.body);
    new MutationObserver(muts => {
        for (const m of muts) {
            if (m.type === 'characterData') {
                const el = m.target.parentElement;
                if (el && el.classList.contains('material-icons-outlined')) convertIcon(el);
            } else {
                // textContent = 'visibility' sur une icône déjà convertie -> nouveau nœud texte
                if (m.target.nodeType === 1 && m.target.classList.contains('material-icons-outlined')) convertIcon(m.target);
                m.addedNodes.forEach(convertIconsIn);
            }
        }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
