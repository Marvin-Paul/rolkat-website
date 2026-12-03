<?php

if (!defined('ABSPATH')) {
    exit;
}

function rolkat_jobs_table_name()
{
    global $wpdb;
    return $wpdb->prefix . 'job_applications';
}

function rolkat_install_jobs_table()
{
    global $wpdb;

    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $table = rolkat_jobs_table_name();
    $collate = $wpdb->get_charset_collate();
    $sql = "CREATE TABLE {$table} (
        id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
        job_id bigint(20) unsigned NOT NULL,
        applicant_name varchar(190) NOT NULL,
        email varchar(190) NOT NULL,
        phone varchar(60) NOT NULL,
        resume_path text NOT NULL,
        resume_name varchar(255) NOT NULL,
        cover_letter longtext NULL,
        portfolio_url varchar(2048) NULL,
        status varchar(20) NOT NULL DEFAULT 'new',
        applied_at datetime NOT NULL,
        PRIMARY KEY  (id),
        KEY job_id (job_id),
        KEY status (status),
        KEY applied_at (applied_at)
    ) {$collate};";

    dbDelta($sql);
    update_option('rolkat_jobs_db_version', '1');
}
add_action('after_switch_theme', 'rolkat_install_jobs_table');

function rolkat_maybe_install_jobs_table()
{
    if (get_option('rolkat_jobs_db_version') !== '1') {
        rolkat_install_jobs_table();
    }
}
add_action('admin_init', 'rolkat_maybe_install_jobs_table');

function rolkat_register_job_listing_type()
{
    register_post_type('job_listing', array(
        'labels' => array(
            'name' => __('Jobs', 'rolkat'),
            'singular_name' => __('Job', 'rolkat'),
            'add_new_item' => __('Add a job', 'rolkat'),
            'edit_item' => __('Edit job', 'rolkat'),
            'menu_name' => __('Jobs', 'rolkat'),
        ),
        'public' => true,
        'has_archive' => 'careers',
        'show_in_rest' => true,
        'menu_icon' => 'dashicons-businessperson',
        'rewrite' => array('slug' => 'careers'),
        'capability_type' => 'post',
        'map_meta_cap' => true,
        'capabilities' => array(
            'edit_post' => 'manage_options',
            'read_post' => 'read',
            'delete_post' => 'manage_options',
            'edit_posts' => 'manage_options',
            'edit_others_posts' => 'manage_options',
            'publish_posts' => 'manage_options',
            'read_private_posts' => 'manage_options',
            'delete_posts' => 'manage_options',
            'delete_private_posts' => 'manage_options',
            'delete_published_posts' => 'manage_options',
            'delete_others_posts' => 'manage_options',
            'edit_private_posts' => 'manage_options',
            'edit_published_posts' => 'manage_options',
            'create_posts' => 'manage_options',
        ),
        'supports' => array('title', 'editor', 'excerpt'),
    ));
}
add_action('init', 'rolkat_register_job_listing_type');

function rolkat_register_job_meta_box()
{
    add_meta_box(
        'rolkat-job-details',
        __('Job details', 'rolkat'),
        'rolkat_render_job_meta_box',
        'job_listing',
        'normal',
        'high'
    );
}
add_action('add_meta_boxes_job_listing', 'rolkat_register_job_meta_box');

function rolkat_render_job_meta_box($post)
{
    wp_nonce_field('rolkat_save_job_details', 'rolkat_job_details_nonce');
    $fields = array(
        'department' => get_post_meta($post->ID, '_rolkat_job_department', true),
        'location' => get_post_meta($post->ID, '_rolkat_job_location', true),
        'job_type' => get_post_meta($post->ID, '_rolkat_job_type', true),
        'salary_range' => get_post_meta($post->ID, '_rolkat_job_salary_range', true),
        'deadline' => get_post_meta($post->ID, '_rolkat_job_deadline', true),
        'status' => get_post_meta($post->ID, '_rolkat_job_status', true) ?: 'open',
        'requirements' => get_post_meta($post->ID, '_rolkat_job_requirements', true),
    );
    ?>
    <div class="rolkat-job-meta-grid">
        <p><label for="rolkat-job-department"><?php esc_html_e('Department', 'rolkat'); ?></label><br>
            <input class="widefat" id="rolkat-job-department" name="rolkat_job_department" value="<?php echo esc_attr($fields['department']); ?>" required></p>
        <p><label for="rolkat-job-location"><?php esc_html_e('Location', 'rolkat'); ?></label><br>
            <input class="widefat" id="rolkat-job-location" name="rolkat_job_location" value="<?php echo esc_attr($fields['location']); ?>" required></p>
        <p><label for="rolkat-job-type"><?php esc_html_e('Job type', 'rolkat'); ?></label><br>
            <select class="widefat" id="rolkat-job-type" name="rolkat_job_type">
                <?php foreach (rolkat_job_types() as $type) : ?>
                    <option value="<?php echo esc_attr($type); ?>" <?php selected($fields['job_type'], $type); ?>><?php echo esc_html($type); ?></option>
                <?php endforeach; ?>
            </select></p>
        <p><label for="rolkat-job-salary"><?php esc_html_e('Salary range (optional)', 'rolkat'); ?></label><br>
            <input class="widefat" id="rolkat-job-salary" name="rolkat_job_salary_range" value="<?php echo esc_attr($fields['salary_range']); ?>"></p>
        <p><label for="rolkat-job-deadline"><?php esc_html_e('Application deadline (optional)', 'rolkat'); ?></label><br>
            <input class="widefat" id="rolkat-job-deadline" name="rolkat_job_deadline" type="date" value="<?php echo esc_attr($fields['deadline']); ?>"></p>
        <p><label for="rolkat-job-status"><?php esc_html_e('Listing status', 'rolkat'); ?></label><br>
            <select class="widefat" id="rolkat-job-status" name="rolkat_job_status">
                <option value="open" <?php selected($fields['status'], 'open'); ?>><?php esc_html_e('Open', 'rolkat'); ?></option>
                <option value="closed" <?php selected($fields['status'], 'closed'); ?>><?php esc_html_e('Closed', 'rolkat'); ?></option>
            </select></p>
    </div>
    <p><label for="rolkat-job-requirements"><?php esc_html_e('Requirements', 'rolkat'); ?></label><br>
        <textarea class="widefat" id="rolkat-job-requirements" name="rolkat_job_requirements" rows="5"><?php echo esc_textarea($fields['requirements']); ?></textarea></p>
    <p><?php esc_html_e('Use the main editor above for the full job description. To show this role publicly, set the WordPress post status to Published, set Listing status to Open, and leave the deadline blank or set it to today or a future date. Preview dashboard jobs are separate and do not sync to WordPress.', 'rolkat'); ?></p>
    <?php
}

function rolkat_job_types()
{
    return array('Full-time', 'Part-time', 'Contract', 'Internship');
}

function rolkat_save_job_details($post_id)
{
    if (
        !isset($_POST['rolkat_job_details_nonce']) ||
        !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['rolkat_job_details_nonce'])), 'rolkat_save_job_details') ||
        (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) ||
        !current_user_can('edit_post', $post_id)
    ) {
        return;
    }

    $type = isset($_POST['rolkat_job_type']) ? sanitize_text_field(wp_unslash($_POST['rolkat_job_type'])) : '';
    $status = isset($_POST['rolkat_job_status']) ? sanitize_key(wp_unslash($_POST['rolkat_job_status'])) : 'open';
    $deadline = isset($_POST['rolkat_job_deadline']) ? sanitize_text_field(wp_unslash($_POST['rolkat_job_deadline'])) : '';
    if (!in_array($type, rolkat_job_types(), true)) {
        $type = 'Full-time';
    }
    if (!in_array($status, array('open', 'closed'), true)) {
        $status = 'closed';
    }
    if ($deadline && (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $deadline) || !checkdate((int) substr($deadline, 5, 2), (int) substr($deadline, 8, 2), (int) substr($deadline, 0, 4)))) {
        $deadline = '';
    }

    $values = array(
        '_rolkat_job_department' => isset($_POST['rolkat_job_department']) ? sanitize_text_field(wp_unslash($_POST['rolkat_job_department'])) : '',
        '_rolkat_job_location' => isset($_POST['rolkat_job_location']) ? sanitize_text_field(wp_unslash($_POST['rolkat_job_location'])) : '',
        '_rolkat_job_type' => $type,
        '_rolkat_job_salary_range' => isset($_POST['rolkat_job_salary_range']) ? sanitize_text_field(wp_unslash($_POST['rolkat_job_salary_range'])) : '',
        '_rolkat_job_deadline' => $deadline,
        '_rolkat_job_status' => $status,
        '_rolkat_job_requirements' => isset($_POST['rolkat_job_requirements']) ? sanitize_textarea_field(wp_unslash($_POST['rolkat_job_requirements'])) : '',
    );
    if (get_post_status($post_id) === 'publish' && (get_the_title($post_id) === '' || $values['_rolkat_job_department'] === '' || $values['_rolkat_job_location'] === '')) {
        $values['_rolkat_job_status'] = 'closed';
        set_transient('rolkat_job_validation_' . get_current_user_id(), __('Published jobs need a title, department, and location. The listing has been closed until those details are added.', 'rolkat'), MINUTE_IN_SECONDS);
    }
    foreach ($values as $key => $value) {
        update_post_meta($post_id, $key, $value);
    }
}
add_action('save_post_job_listing', 'rolkat_save_job_details');

function rolkat_job_validation_admin_notice()
{
    $key = 'rolkat_job_validation_' . get_current_user_id();
    $message = get_transient($key);
    if ($message) {
        delete_transient($key);
        printf('<div class="notice notice-error"><p>%s</p></div>', esc_html($message));
    }
}
add_action('admin_notices', 'rolkat_job_validation_admin_notice');

function rolkat_job_is_public($post_id)
{
    $deadline = get_post_meta($post_id, '_rolkat_job_deadline', true);
    return get_post_status($post_id) === 'publish'
        && get_post_meta($post_id, '_rolkat_job_status', true) === 'open'
        && (!$deadline || $deadline >= current_time('Y-m-d'));
}

function rolkat_filter_job_archive($query)
{
    if (is_admin() || !$query->is_main_query() || !$query->is_post_type_archive('job_listing')) {
        return;
    }
    $query->set('meta_query', array(
        'relation' => 'AND',
        array('key' => '_rolkat_job_status', 'value' => 'open'),
        array(
            'relation' => 'OR',
            array('key' => '_rolkat_job_deadline', 'compare' => 'NOT EXISTS'),
            array('key' => '_rolkat_job_deadline', 'value' => '', 'compare' => '='),
            array('key' => '_rolkat_job_deadline', 'value' => current_time('Y-m-d'), 'compare' => '>=', 'type' => 'DATE'),
        ),
    ));
    $query->set('posts_per_page', -1);
}
add_action('pre_get_posts', 'rolkat_filter_job_archive');

function rolkat_jobs_enqueue_assets()
{
    if (!is_post_type_archive('job_listing') && !is_singular('job_listing')) {
        return;
    }
    $version = wp_get_theme()->get('Version');
    wp_enqueue_style('rolkat-jobs', get_template_directory_uri() . '/assets/css/jobs.css', array('rolkat-style'), $version);
    wp_enqueue_script('rolkat-jobs', get_template_directory_uri() . '/assets/js/jobs.js', array('rolkat-lucide'), $version, true);
    wp_localize_script('rolkat-jobs', 'rolkatJobs', array(
        'apiUrl' => esc_url_raw(rest_url('rolkat/v1/applications')),
        'nonce' => wp_create_nonce('wp_rest'),
        'maxFileBytes' => 5 * MB_IN_BYTES,
        'maxFileLabel' => '5 MB',
    ));
}
add_action('wp_enqueue_scripts', 'rolkat_jobs_enqueue_assets');

function rolkat_register_job_routes()
{
    register_rest_route('rolkat/v1', '/applications', array(
        'methods' => 'POST',
        'callback' => 'rolkat_submit_job_application',
        'permission_callback' => '__return_true',
    ));
}
add_action('rest_api_init', 'rolkat_register_job_routes');

function rolkat_application_upload_directory($uploads)
{
    $directory = rolkat_private_upload_root();
    $uploads['basedir'] = $directory;
    $uploads['baseurl'] = '';
    $uploads['subdir'] = '';
    $uploads['path'] = $directory;
    $uploads['url'] = '';
    $uploads['error'] = false;
    return $uploads;
}

function rolkat_private_upload_root()
{
    if (defined('ROLKAT_PRIVATE_UPLOAD_DIR') && ROLKAT_PRIVATE_UPLOAD_DIR) {
        return wp_normalize_path(untrailingslashit(ROLKAT_PRIVATE_UPLOAD_DIR));
    }
    return wp_normalize_path(trailingslashit(dirname(untrailingslashit(ABSPATH))) . 'rolkat-private-applications');
}

function rolkat_prepare_private_upload_directory($directory)
{
    if (!wp_mkdir_p($directory)) {
        return new WP_Error('upload_directory', __('Could not prepare secure CV storage.', 'rolkat'));
    }
    $guard_files = array(
        'index.php' => "<?php\n// Silence is golden.\n",
        '.htaccess' => "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n",
        'web.config' => "<?xml version=\"1.0\"?><configuration><system.webServer><directoryBrowse enabled=\"false\"/><security><authorization><remove users=\"*\" roles=\"\" verbs=\"\"/><add accessType=\"Deny\" users=\"*\"/></authorization></security></system.webServer></configuration>",
    );
    foreach ($guard_files as $name => $contents) {
        $path = trailingslashit($directory) . $name;
        if (!file_exists($path) && file_put_contents($path, $contents) === false) {
            return new WP_Error('upload_directory', __('Could not secure CV storage.', 'rolkat'));
        }
    }
    return true;
}

function rolkat_private_resume_path($path)
{
    $private_root = realpath(rolkat_private_upload_root());
    $file = realpath($path);
    if (!$private_root || !$file || !is_file($file)) {
        return false;
    }
    $private_root = trailingslashit(wp_normalize_path($private_root));
    $file = wp_normalize_path($file);
    return strpos($file, $private_root) === 0 ? $file : false;
}

function rolkat_remove_private_resume($path)
{
    if (!file_exists($path)) {
        return true;
    }
    $private_file = rolkat_private_resume_path($path);
    if (!$private_file) {
        return new WP_Error('invalid_private_resume', __('The CV path is outside private storage.', 'rolkat'));
    }
    if (!unlink($private_file)) {
        return new WP_Error('private_resume_delete', __('Could not remove the private CV file.', 'rolkat'));
    }
    return true;
}

function rolkat_validate_resume_upload($file)
{
    if (!isset($file['error']) || is_array($file['error']) || $file['error'] !== UPLOAD_ERR_OK) {
        return new WP_Error('resume_upload', __('Please upload your CV again.', 'rolkat'));
    }
    if (empty($file['tmp_name']) || !is_uploaded_file($file['tmp_name'])) {
        return new WP_Error('resume_upload', __('The uploaded CV could not be verified.', 'rolkat'));
    }
    if ((int) $file['size'] < 1 || (int) $file['size'] > 5 * MB_IN_BYTES) {
        return new WP_Error('resume_size', __('CV files must be no larger than 5 MB.', 'rolkat'));
    }

    $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
    if (!in_array($extension, array('pdf', 'docx'), true)) {
        return new WP_Error('resume_type', __('Please upload a PDF or DOCX file.', 'rolkat'));
    }
    $filetype = wp_check_filetype_and_ext($file['tmp_name'], sanitize_file_name($file['name']), array(
        'pdf' => 'application/pdf',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ));
    $expected_mime = $extension === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (empty($filetype['ext']) || $filetype['ext'] !== $extension || $filetype['type'] !== $expected_mime) {
        return new WP_Error('resume_type', __('The CV file type does not match its extension.', 'rolkat'));
    }
    if (function_exists('finfo_open')) {
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $detected_mime = $finfo ? finfo_file($finfo, $file['tmp_name']) : '';
        if ($finfo) {
            finfo_close($finfo);
        }
        $valid_mimes = $extension === 'pdf'
            ? array('application/pdf')
            : array('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip');
        if ($detected_mime && !in_array($detected_mime, $valid_mimes, true)) {
            return new WP_Error('resume_type', __('The CV file contents do not match a supported format.', 'rolkat'));
        }
    }

    $handle = fopen($file['tmp_name'], 'rb');
    $signature = $handle ? fread($handle, 8) : '';
    if ($handle) {
        fclose($handle);
    }
    if (($extension === 'pdf' && strpos($signature, '%PDF-') !== 0) || ($extension === 'docx' && substr($signature, 0, 2) !== 'PK')) {
        return new WP_Error('resume_type', __('The CV file contents are not a valid PDF or DOCX file.', 'rolkat'));
    }
    if ($extension === 'docx') {
        if (!class_exists('ZipArchive')) {
            return new WP_Error('resume_type', __('DOCX verification is unavailable on this server. Please upload a PDF CV.', 'rolkat'));
        }
        $archive = new ZipArchive();
        if ($archive->open($file['tmp_name']) !== true) {
            return new WP_Error('resume_type', __('The DOCX file is not a valid Word document.', 'rolkat'));
        }
        $valid_document = $archive->locateName('[Content_Types].xml') !== false
            && $archive->locateName('word/document.xml') !== false;
        $archive->close();
        if (!$valid_document) {
            return new WP_Error('resume_type', __('The DOCX file is not a valid Word document.', 'rolkat'));
        }
    }
    return true;
}

function rolkat_save_private_resume($file)
{
    require_once ABSPATH . 'wp-admin/includes/file.php';
    $valid = rolkat_validate_resume_upload($file);
    if (is_wp_error($valid)) {
        return $valid;
    }

    $private_dir = rolkat_private_upload_root();
    $prepared = rolkat_prepare_private_upload_directory($private_dir);
    if (is_wp_error($prepared)) {
        return $prepared;
    }

    $overrides = array(
        'test_form' => false,
        'mimes' => array(
            'pdf' => 'application/pdf',
            'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ),
        'unique_filename_callback' => function ($directory, $name, $extension) {
            return wp_generate_password(32, false, false) . $extension;
        },
    );
    add_filter('upload_dir', 'rolkat_application_upload_directory');
    $result = wp_handle_upload($file, $overrides);
    remove_filter('upload_dir', 'rolkat_application_upload_directory');
    if (!empty($result['error'])) {
        return new WP_Error('resume_upload', $result['error']);
    }
    return array(
        'path' => $result['file'],
        'name' => sanitize_file_name($file['name']),
    );
}

function rolkat_submit_job_application(WP_REST_Request $request)
{
    global $wpdb;

    $nonce = $request->get_header('X-WP-Nonce');
    if (!$nonce || !wp_verify_nonce($nonce, 'wp_rest')) {
        return new WP_Error('invalid_nonce', __('Your form session expired. Refresh the page and try again.', 'rolkat'), array('status' => 403));
    }
    $honeypot_value = $request->get_param('rolkat_application_trap');
    $legacy_honeypot_value = $request->get_param('company_website');
    $honeypot = is_scalar($honeypot_value) ? sanitize_text_field((string) $honeypot_value) : '';
    $legacy_honeypot = is_scalar($legacy_honeypot_value) ? sanitize_text_field((string) $legacy_honeypot_value) : '';
    if ($honeypot !== '' || $legacy_honeypot !== '') {
        return new WP_Error('application_verification_failed', __('This form could not be verified. Refresh the page and try again.', 'rolkat'), array('status' => 400));
    }

    $job_id_value = $request->get_param('job_id');
    $job_id = is_scalar($job_id_value) ? absint($job_id_value) : 0;
    if (!$job_id || get_post_type($job_id) !== 'job_listing' || !rolkat_job_is_public($job_id)) {
        return new WP_Error('job_unavailable', __('This job is no longer accepting applications.', 'rolkat'), array('status' => 404));
    }

    $name_value = $request->get_param('applicant_name');
    $email_value = $request->get_param('email');
    $phone_value = $request->get_param('phone');
    $cover_letter_value = $request->get_param('cover_letter');
    $portfolio_value = $request->get_param('portfolio_url');
    $name = is_string($name_value) ? sanitize_text_field($name_value) : '';
    $email = is_string($email_value) ? sanitize_email($email_value) : '';
    $phone = is_string($phone_value) ? sanitize_text_field($phone_value) : '';
    $cover_letter = is_string($cover_letter_value) ? sanitize_textarea_field($cover_letter_value) : '';
    $portfolio = is_string($portfolio_value) ? esc_url_raw($portfolio_value) : '';
    if ($name === '' || strlen($name) > 190 || !is_email($email) || strlen($email) > 190 || $phone === '' || strlen($phone) > 60) {
        return new WP_Error('invalid_application', __('Enter your name, a valid email address, and phone number.', 'rolkat'), array('status' => 400));
    }
    if (strlen($cover_letter) > 20000 || strlen($portfolio) > 2048) {
        return new WP_Error('invalid_application', __('The cover letter or portfolio link is too long.', 'rolkat'), array('status' => 400));
    }
    $files = $request->get_file_params();
    if (empty($files['resume'])) {
        return new WP_Error('resume_required', __('Please attach your CV (PDF or DOCX, up to 5 MB).', 'rolkat'), array('status' => 400));
    }

    $resume = rolkat_save_private_resume($files['resume']);
    if (is_wp_error($resume)) {
        return new WP_Error($resume->get_error_code(), $resume->get_error_message(), array('status' => 400));
    }

    $inserted = $wpdb->insert(
        rolkat_jobs_table_name(),
        array(
            'job_id' => $job_id,
            'applicant_name' => $name,
            'email' => $email,
            'phone' => $phone,
            'resume_path' => $resume['path'],
            'resume_name' => $resume['name'],
            'cover_letter' => $cover_letter,
            'portfolio_url' => $portfolio,
            'status' => 'new',
            'applied_at' => current_time('mysql', true),
        ),
        array('%d', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s')
    );
    if (!$inserted) {
        $cleanup = rolkat_remove_private_resume($resume['path']);
        if (is_wp_error($cleanup)) {
            error_log('ROLKAT could not remove private CV after application save failed: ' . $cleanup->get_error_message());
        }
        error_log('ROLKAT job application could not be saved: ' . $wpdb->last_error);
        return new WP_Error('application_save_failed', __('We could not save your application. Please try again later.', 'rolkat'), array('status' => 500));
    }

    $title = get_the_title($job_id);
    $headers = array('Reply-To: ' . $email);
    $applicant_mail = sprintf(__('Thank you for applying for %s. We have received your application.', 'rolkat'), $title);
    $application_admin_url = add_query_arg(array(
        'post_type' => 'job_listing',
        'page' => 'rolkat-job-applications',
        'job_id' => $job_id,
        'application_id' => $wpdb->insert_id,
    ), admin_url('edit.php'));
    $admin_mail = sprintf(
        "A new application was submitted.\n\nJob: %s\nApplicant: %s\nEmail: %s\nPhone: %s\nApplication ID: %d\nManage application and download CV (administrator sign-in required): %s\n",
        $title,
        $name,
        $email,
        $phone,
        $wpdb->insert_id,
        $application_admin_url
    );
    $notify = sanitize_email(get_option('admin_email'));
    $company_email = sanitize_email(rolkat_get_email());
    if (is_email($company_email)) {
        $notify = $company_email;
    }
    if (!wp_mail($email, sprintf(__('Application received: %s', 'rolkat'), $title), $applicant_mail)) {
        error_log('ROLKAT could not send application confirmation to applicant ID ' . $wpdb->insert_id);
    }
    if (is_email($notify) && !wp_mail($notify, sprintf(__('New job application: %s', 'rolkat'), $title), $admin_mail, $headers)) {
        error_log('ROLKAT could not send job application notification for application ID ' . $wpdb->insert_id);
    }

    return new WP_REST_Response(array(
        'success' => true,
        'message' => __('Thank you. Your application has been submitted.', 'rolkat'),
    ), 201);
}

function rolkat_register_applicant_admin_page()
{
    add_submenu_page(
        'edit.php?post_type=job_listing',
        __('Applicants', 'rolkat'),
        __('Applicants', 'rolkat'),
        'manage_options',
        'rolkat-job-applications',
        'rolkat_render_applicant_admin_page'
    );
}
add_action('admin_menu', 'rolkat_register_applicant_admin_page');

function rolkat_render_applicant_admin_page()
{
    global $wpdb;
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You do not have permission to view applicants.', 'rolkat'));
    }

    $table = rolkat_jobs_table_name();
    $selected_job = isset($_GET['job_id']) ? absint($_GET['job_id']) : 0;
    $selected_application = isset($_GET['application_id']) ? absint($_GET['application_id']) : 0;
    $jobs = get_posts(array('post_type' => 'job_listing', 'post_status' => array('publish', 'draft', 'pending', 'private'), 'posts_per_page' => -1));
    $counts = $wpdb->get_results("SELECT job_id, COUNT(*) AS application_count FROM {$table} GROUP BY job_id", OBJECT_K);
    ?>
    <div class="wrap">
        <h1><?php esc_html_e('Job applicants', 'rolkat'); ?></h1>
        <p><?php esc_html_e('Applications and CV files are visible to administrators only.', 'rolkat'); ?></p>
        <p>
            <a class="button" href="<?php echo esc_url(wp_nonce_url(admin_url('admin-post.php?action=rolkat_export_job_applications&job_id=' . $selected_job), 'rolkat_export_job_applications')); ?>">
                <?php esc_html_e('Export applicants to CSV', 'rolkat'); ?>
            </a>
        </p>
        <h2><?php esc_html_e('Jobs and applicant counts', 'rolkat'); ?></h2>
        <table class="widefat striped">
            <thead><tr><th><?php esc_html_e('Job', 'rolkat'); ?></th><th><?php esc_html_e('Status', 'rolkat'); ?></th><th><?php esc_html_e('Applicants', 'rolkat'); ?></th><th><?php esc_html_e('Manage', 'rolkat'); ?></th></tr></thead>
            <tbody>
            <?php foreach ($jobs as $job) : ?>
                <?php $status = get_post_meta($job->ID, '_rolkat_job_status', true) ?: 'open'; ?>
                <tr>
                    <td><?php echo esc_html(get_the_title($job)); ?></td>
                    <td><?php echo esc_html($job->post_status === 'publish' ? $status : ucfirst($job->post_status)); ?></td>
                    <td><?php echo esc_html(isset($counts[$job->ID]) ? $counts[$job->ID]->application_count : '0'); ?></td>
                    <td><a href="<?php echo esc_url(add_query_arg(array('post_type' => 'job_listing', 'page' => 'rolkat-job-applications', 'job_id' => $job->ID), admin_url('edit.php'))); ?>"><?php esc_html_e('View applicants', 'rolkat'); ?></a> ·
                        <a href="<?php echo esc_url(get_edit_post_link($job->ID)); ?>"><?php esc_html_e('Edit job', 'rolkat'); ?></a></td>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table>

        <h2><?php echo esc_html($selected_job ? sprintf(__('Applicants: %s', 'rolkat'), get_the_title($selected_job)) : __('All applicants', 'rolkat')); ?></h2>
        <?php
        $query = "SELECT * FROM {$table}";
        $args = array();
        if ($selected_job && $selected_application) {
            $query .= ' WHERE job_id = %d AND id = %d';
            $args[] = $selected_job;
            $args[] = $selected_application;
        } elseif ($selected_application) {
            $query .= ' WHERE id = %d';
            $args[] = $selected_application;
        } elseif ($selected_job) {
            $query .= ' WHERE job_id = %d';
            $args[] = $selected_job;
        }
        $query .= ' ORDER BY applied_at DESC';
        $applications = $args ? $wpdb->get_results($wpdb->prepare($query, $args)) : $wpdb->get_results($query);
        ?>
        <table class="widefat striped">
            <thead><tr>
                <th><?php esc_html_e('Applied', 'rolkat'); ?></th><th><?php esc_html_e('Job', 'rolkat'); ?></th>
                <th><?php esc_html_e('Candidate', 'rolkat'); ?></th><th><?php esc_html_e('Contact', 'rolkat'); ?></th>
                <th><?php esc_html_e('CV', 'rolkat'); ?></th><th><?php esc_html_e('Cover letter / Portfolio', 'rolkat'); ?></th>
                <th><?php esc_html_e('Status / Actions', 'rolkat'); ?></th>
            </tr></thead>
            <tbody>
            <?php if (!$applications) : ?>
                <tr><td colspan="7"><?php esc_html_e('No applications found.', 'rolkat'); ?></td></tr>
            <?php endif; ?>
            <?php foreach ($applications as $application) : ?>
                <tr>
                    <td><?php echo esc_html(mysql2date('Y-m-d H:i', $application->applied_at)); ?></td>
                    <td><?php echo esc_html(get_the_title($application->job_id) ?: __('Deleted job', 'rolkat')); ?></td>
                    <td><?php echo esc_html($application->applicant_name); ?></td>
                    <td><a href="<?php echo esc_url('mailto:' . $application->email); ?>"><?php echo esc_html($application->email); ?></a><br><?php echo esc_html($application->phone); ?></td>
                    <td><a href="<?php echo esc_url(wp_nonce_url(admin_url('admin-post.php?action=rolkat_download_resume&application_id=' . $application->id), 'rolkat_download_resume_' . $application->id)); ?>"><?php echo esc_html($application->resume_name); ?></a></td>
                    <td><?php echo esc_html($application->cover_letter); ?>
                        <?php if ($application->portfolio_url) : ?><br><a href="<?php echo esc_url($application->portfolio_url); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e('Portfolio', 'rolkat'); ?></a><?php endif; ?></td>
                    <td>
                        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
                            <?php wp_nonce_field('rolkat_update_application_' . $application->id); ?>
                            <input type="hidden" name="action" value="rolkat_update_application">
                            <input type="hidden" name="application_id" value="<?php echo esc_attr($application->id); ?>">
                            <select name="status" aria-label="<?php esc_attr_e('Application status', 'rolkat'); ?>">
                                <?php foreach (array('new', 'reviewed', 'shortlisted', 'rejected') as $status) : ?>
                                    <option value="<?php echo esc_attr($status); ?>" <?php selected($application->status, $status); ?>><?php echo esc_html(ucfirst($status)); ?></option>
                                <?php endforeach; ?>
                            </select>
                            <button class="button button-small" type="submit"><?php esc_html_e('Save', 'rolkat'); ?></button>
                        </form>
                        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>" onsubmit="return confirm('<?php echo esc_js(__('Delete this application and its CV?', 'rolkat')); ?>');">
                            <?php wp_nonce_field('rolkat_delete_application_' . $application->id); ?>
                            <input type="hidden" name="action" value="rolkat_delete_application">
                            <input type="hidden" name="application_id" value="<?php echo esc_attr($application->id); ?>">
                            <button class="button-link-delete" type="submit"><?php esc_html_e('Delete', 'rolkat'); ?></button>
                        </form>
                    </td>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table>
    </div>
    <?php
}

function rolkat_application_admin_postback()
{
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You do not have permission to manage applications.', 'rolkat'), '', array('response' => 403));
    }
    global $wpdb;
    $table = rolkat_jobs_table_name();
    $id = isset($_POST['application_id']) && is_scalar($_POST['application_id']) ? absint($_POST['application_id']) : 0;
    if (!$id) {
        wp_die(esc_html__('Application not found.', 'rolkat'), '', array('response' => 404));
    }

    $action = isset($_POST['action']) && is_string($_POST['action']) ? sanitize_key(wp_unslash($_POST['action'])) : '';
    if ($action === 'rolkat_update_application') {
        check_admin_referer('rolkat_update_application_' . $id);
        $status = isset($_POST['status']) && is_string($_POST['status']) ? sanitize_key(wp_unslash($_POST['status'])) : '';
        if (!in_array($status, array('new', 'reviewed', 'shortlisted', 'rejected'), true)) {
            wp_die(esc_html__('Invalid application status.', 'rolkat'), '', array('response' => 400));
        }
        $updated = $wpdb->update($table, array('status' => $status), array('id' => $id), array('%s'), array('%d'));
        if ($updated === false) {
            wp_die(esc_html__('Could not update application status.', 'rolkat'), '', array('response' => 500));
        }
    } elseif ($action === 'rolkat_delete_application') {
        check_admin_referer('rolkat_delete_application_' . $id);
        $application = $wpdb->get_row($wpdb->prepare("SELECT resume_path FROM {$table} WHERE id = %d", $id));
        if (!$application) {
            wp_die(esc_html__('Application not found.', 'rolkat'), '', array('response' => 404));
        }
        $removed = rolkat_remove_private_resume($application->resume_path);
        if (is_wp_error($removed)) {
            wp_die(esc_html($removed->get_error_message()), '', array('response' => 500));
        }
        if ($wpdb->delete($table, array('id' => $id), array('%d')) === false) {
            wp_die(esc_html__('Could not delete application.', 'rolkat'), '', array('response' => 500));
        }
    } else {
        wp_die(esc_html__('Invalid application action.', 'rolkat'), '', array('response' => 400));
    }
    wp_safe_redirect(admin_url('edit.php?post_type=job_listing&page=rolkat-job-applications'));
    exit;
}
add_action('admin_post_rolkat_update_application', 'rolkat_application_admin_postback');
add_action('admin_post_rolkat_delete_application', 'rolkat_application_admin_postback');

function rolkat_download_resume()
{
    global $wpdb;
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You do not have permission to download CV files.', 'rolkat'), '', array('response' => 403));
    }
    $id = isset($_GET['application_id']) && is_scalar($_GET['application_id']) ? absint($_GET['application_id']) : 0;
    check_admin_referer('rolkat_download_resume_' . $id);
    $table = rolkat_jobs_table_name();
    $application = $wpdb->get_row($wpdb->prepare("SELECT resume_path, resume_name FROM {$table} WHERE id = %d", $id));
    if (!$application) {
        wp_die(esc_html__('CV file not found.', 'rolkat'), '', array('response' => 404));
    }

    $file = rolkat_private_resume_path($application->resume_path);
    if (!$file) {
        wp_die(esc_html__('CV file is unavailable.', 'rolkat'), '', array('response' => 404));
    }
    $extension = strtolower(pathinfo($application->resume_name, PATHINFO_EXTENSION));
    $mime = $extension === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    nocache_headers();
    header('X-Content-Type-Options: nosniff');
    header('Content-Type: ' . $mime);
    header('Content-Disposition: attachment; filename="' . sanitize_file_name($application->resume_name) . '"');
    header('Content-Length: ' . filesize($file));
    readfile($file);
    exit;
}
add_action('admin_post_rolkat_download_resume', 'rolkat_download_resume');

function rolkat_export_job_applications()
{
    global $wpdb;
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You do not have permission to export applicants.', 'rolkat'), '', array('response' => 403));
    }
    check_admin_referer('rolkat_export_job_applications');
    $job_id = isset($_GET['job_id']) && is_scalar($_GET['job_id']) ? absint($_GET['job_id']) : 0;
    $table = rolkat_jobs_table_name();
    if ($job_id) {
        $applications = $wpdb->get_results($wpdb->prepare("SELECT * FROM {$table} WHERE job_id = %d ORDER BY applied_at DESC", $job_id));
    } else {
        $applications = $wpdb->get_results("SELECT * FROM {$table} ORDER BY applied_at DESC");
    }

    $safe_cell = function ($value) {
        $value = (string) $value;
        return preg_match('/^[\s]*[=+\-@]/', $value) ? "'" . $value : $value;
    };
    nocache_headers();
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename=rolkat-job-applicants.csv');
    $output = fopen('php://output', 'w');
    fputcsv($output, array('Applied at', 'Job', 'Name', 'Email', 'Phone', 'Status', 'Portfolio', 'Cover letter'));
    foreach ($applications as $application) {
        fputcsv($output, array_map($safe_cell, array(
            $application->applied_at,
            get_the_title($application->job_id),
            $application->applicant_name,
            $application->email,
            $application->phone,
            $application->status,
            $application->portfolio_url,
            $application->cover_letter,
        )));
    }
    fclose($output);
    exit;
}
add_action('admin_post_rolkat_export_job_applications', 'rolkat_export_job_applications');

function rolkat_job_application_count_column($columns)
{
    $columns['job_listing_status'] = __('Listing status', 'rolkat');
    $columns['job_applications'] = __('Applicants', 'rolkat');
    return $columns;
}
add_filter('manage_job_listing_posts_columns', 'rolkat_job_application_count_column');

function rolkat_job_application_count_content($column, $post_id)
{
    if ($column === 'job_listing_status') {
        if (get_post_status($post_id) !== 'publish') {
            echo esc_html(ucfirst(get_post_status($post_id)));
            return;
        }
        $status = get_post_meta($post_id, '_rolkat_job_status', true) ?: 'open';
        $next_status = $status === 'open' ? 'closed' : 'open';
        $url = wp_nonce_url(
            admin_url('admin-post.php?action=rolkat_toggle_job_status&job_id=' . $post_id),
            'rolkat_toggle_job_status_' . $post_id
        );
        printf(
            '%1$s · <a href="%2$s">%3$s</a>',
            esc_html(ucfirst($status)),
            esc_url($url),
            esc_html($next_status === 'open' ? __('Reopen', 'rolkat') : __('Close', 'rolkat'))
        );
        return;
    }
    if ($column !== 'job_applications') {
        return;
    }
    global $wpdb;
    $count = $wpdb->get_var($wpdb->prepare('SELECT COUNT(*) FROM ' . rolkat_jobs_table_name() . ' WHERE job_id = %d', $post_id));
    $url = add_query_arg(array('post_type' => 'job_listing', 'page' => 'rolkat-job-applications', 'job_id' => $post_id), admin_url('edit.php'));
    printf('<a href="%s">%s</a>', esc_url($url), esc_html((string) $count));
}
add_action('manage_job_listing_posts_custom_column', 'rolkat_job_application_count_content', 10, 2);

function rolkat_toggle_job_status()
{
    $job_id = isset($_GET['job_id']) && is_scalar($_GET['job_id']) ? absint($_GET['job_id']) : 0;
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('You do not have permission to change job status.', 'rolkat'), '', array('response' => 403));
    }
    check_admin_referer('rolkat_toggle_job_status_' . $job_id);
    if (!$job_id || get_post_type($job_id) !== 'job_listing' || get_post_status($job_id) !== 'publish') {
        wp_die(esc_html__('Published job not found.', 'rolkat'), '', array('response' => 404));
    }
    $status = get_post_meta($job_id, '_rolkat_job_status', true) ?: 'open';
    update_post_meta($job_id, '_rolkat_job_status', $status === 'open' ? 'closed' : 'open');
    wp_safe_redirect(admin_url('edit.php?post_type=job_listing'));
    exit;
}
add_action('admin_post_rolkat_toggle_job_status', 'rolkat_toggle_job_status');

function rolkat_delete_job_applications($post_id, $post)
{
    if (!$post || $post->post_type !== 'job_listing') {
        return;
    }
    global $wpdb;
    $table = rolkat_jobs_table_name();
    $applications = $wpdb->get_results($wpdb->prepare("SELECT id, resume_path FROM {$table} WHERE job_id = %d", $post_id));
    foreach ($applications as $application) {
        $removed = rolkat_remove_private_resume($application->resume_path);
        if (is_wp_error($removed)) {
            error_log(sprintf('ROLKAT could not remove private CV for deleted job application %d: %s', $application->id, $removed->get_error_message()));
        }
    }
    if ($wpdb->delete($table, array('job_id' => $post_id), array('%d')) === false) {
        error_log('ROLKAT could not delete applications for job ID ' . $post_id . ': ' . $wpdb->last_error);
    }
}
add_action('before_delete_post', 'rolkat_delete_job_applications', 10, 2);
